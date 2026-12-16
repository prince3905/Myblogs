const axios = require('axios');
const cheerio = require('cheerio');
const LiveAlert = require('./liveAlert.model');
const { resolveOfficialGovtPortal, isDisallowedThirdPartyDomain } = require('../../shared/utils/govtPortalMap');
const { extractDateFromSlugOrText, parseFlexibleDate } = require('../../shared/utils/dateExtractor');
const { calculateIndexingPriority } = require('../seo/seoAutomation.hook');
const { sanitizeAndDeduplicateTitle } = require('../../shared/utils/titleSanitizer');
const { sanitizeJobSlug } = require('../../shared/utils/jobSeoOptimizer');

const USER_AGENTS = [
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15',
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:125.0) Gecko/20100101 Firefox/125.0',
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/123.0.0.0 Safari/537.36 OPR/109.0.0.0',
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36'
];

function getRandomUA() {
  return USER_AGENTS[Math.floor(Math.random() * USER_AGENTS.length)];
}

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

// Regex to identify board/organisation names
const BOARD_PATTERNS = [
  /\bUPSC\b/i, /\bSSC\b/i, /\bRRB\b/i, /\bIBPS\b/i, /\bISRO\b/i, /\bDRDO\b/i,
  /\bLIC\b/i, /\bSBI\b/i, /\bRBI\b/i, /\bNavy\b/i, /\bArmy\b/i, /\bAir Force\b/i,
  /\bPSC\b/i, /\bHigh Court\b/i, /\bRailway\b/i, /\bPolice\b/i, /\bCSIR\b/i, /\bUGC\b/i,
  /\bCBSE\b/i, /\bNTA\b/i, /\bICAR\b/i, /\bBARC\b/i, /\bHAL\b/i, /\bIOCL\b/i,
  /\bBPCL\b/i, /\bONGC\b/i, /\bHPCL\b/i, /\bGAIL\b/i, /\bNTPC\b/i, /\bBHEL\b/i, /\bSAIL\b/i,
  /\bRPSC\b/i, /\bHCL\b/i, /\bCISF\b/i, /\bUPSSSC\b/i, /\bBPSC\b/i, /\bMPPSC\b/i, /\bDSSSB\b/i,
  /\bNFL\b/i, /\bBSNL\b/i, /\bCTET\b/i, /\bUPPBPB\b/i, /\bCSBC\b/i, /\bMPPEB\b/i
];

function extractBoardName(title) {
  for (const pattern of BOARD_PATTERNS) {
    const match = title.match(pattern);
    if (match) return match[0].toUpperCase();
  }
  // Fallback to first 2 words if no matched board
  const words = title.trim().split(/\s+/).slice(0, 2).join(' ');
  return words || 'Govt Board';
}

function parseIndianDate(dateStr) {
  if (!dateStr || typeof dateStr !== "string") return null;
  const str = dateStr.trim();
  if (str.includes("अधिसूचना") || str.includes("Check") || str.includes("Notify")) return null;

  // DD/MM/YYYY or DD-MM-YYYY
  let m = str.match(/(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})/);
  if (m) {
    return new Date(parseInt(m[3]), parseInt(m[2]) - 1, parseInt(m[1]), 23, 59, 59);
  }

  // DD Month YYYY e.g. "15 July 2026", "03 August 2026"
  const months = {
    jan: 0, january: 0, feb: 1, february: 1, mar: 2, march: 2, apr: 3, april: 3,
    may: 4, jun: 5, june: 5, jul: 6, july: 6, aug: 7, august: 7, sep: 8, september: 8,
    oct: 9, october: 9, nov: 10, november: 10, dec: 11, december: 11
  };
  m = str.match(/(\d{1,2})\s+([a-zA-Z]+)\s+(\d{4})/);
  if (m) {
    const monthKey = m[2].toLowerCase().slice(0, 3);
    const monthIdx = months[monthKey];
    if (monthIdx !== undefined) {
      return new Date(parseInt(m[3]), monthIdx, parseInt(m[1]), 23, 59, 59);
    }
  }

  const d = new Date(str);
  return isNaN(d.getTime()) ? null : d;
}

function isOldOrExpiredAlert(title = '', parsedDate = null, lastDateStr = '', category = '') {
  const titleLower = title.toLowerCase();

  // Non-application notices (Syllabus, Admit Card, Result, Answer Key, Score Card, etc.) don't have application deadlines
  const isNonApplicationNotice = 
    category === 'Result' ||
    category === 'Admit Card' ||
    category === 'Answer Key' ||
    category === 'Syllabus' ||
    category === 'Admission' ||
    category === 'Certificate Verification' ||
    /\b(admit card|result|answer key|syllabus|counselling|counseling|merit list|score card|exam date|city intimation|cut ?off|allotment)\b/i.test(titleLower);

  // 1. Check exact lastDate against current date (only for job vacancies/applications)
  if (!isNonApplicationNotice && lastDateStr) {
    const deadline = parseIndianDate(lastDateStr);
    if (deadline && deadline < new Date()) {
      return true; // Application deadline expired!
    }
  }

  // 2. Year checks:
  if (!isNonApplicationNotice) {
    // For job vacancies: if recruitment year is in the past (1990-2025) and no 2026+ year is present, it's expired
    const hasPastYear = /\b(19\d\d|200\d|201\d|202[0-5])\b/.test(titleLower);
    const hasCurrentOrFutureYear = /\b(2026|2027|2028)\b/.test(titleLower);

    if (hasPastYear && !hasCurrentOrFutureYear) {
      return true;
    }

    if (parsedDate) {
      const postYear = new Date(parsedDate).getFullYear();
      if (postYear < 2026 && !hasCurrentOrFutureYear) {
        return true;
      }
    }
  } else {
    // For Results, Admit Cards, Answer Keys, etc.:
    // Recruitment exam years (e.g. "SSC CGL 2024 Result" declared in 2026) are normal.
    // Only expire truly ancient archival entries (2021 or older)
    const isAncientYear = /\b(19\d\d|200\d|201\d|202[0-1])\b/.test(titleLower);
    const hasRecentYear = /\b(202[2-8])\b/.test(titleLower);
    if (isAncientYear && !hasRecentYear) {
      return true;
    }
    if (parsedDate) {
      const postYear = new Date(parsedDate).getFullYear();
      if (postYear < 2022 && !hasRecentYear) {
        return true;
      }
    }
  }

  return false;
}

function detectState(title, href) {
  const combined = `${title || ''} ${href || ''}`;

  const stateRules = [
    { name: "Uttar Pradesh", patterns: [/\bup\b/i, /\bupsssc\b/i, /\buppbpb\b/i, /\buppsc\b/i, /\buttar\s+pradesh\b/i, /\ballahabad\b/i, /\blucknow\b/i, /\/up\//i] },
    { name: "Bihar", patterns: [/\bbpsc\b/i, /\bcsbc\b/i, /\bbihar\b/i, /\bbpssc\b/i, /\bbtsc\b/i, /\bbssc\b/i, /\/bihar\//i] },
    { name: "Madhya Pradesh", patterns: [/\bmppeb\b/i, /\bmppsc\b/i, /\bmpesb\b/i, /\bmadhya\s+pradesh\b/i, /\/mp\//i, /\/mppsc\//i] },
    { name: "Delhi", patterns: [/\bdsssb\b/i, /\bdelhi\b/i, /\/delhi\//i] },
    { name: "Rajasthan", patterns: [/\brpsc\b/i, /\brsmssb\b/i, /\brajasthan\b/i, /\brssb\b/i, /\/rpsc\//i] },
    { name: "Haryana", patterns: [/\bhssc\b/i, /\bhpsc\b/i, /\bharyana\b/i, /\/haryana\//i, /\/hssc\//i] },
    { name: "Jharkhand", patterns: [/\bjpsc\b/i, /\bjssc\b/i, /\bjharkhand\b/i, /\/jharkhand\//i] },
    { name: "Uttarakhand", patterns: [/\bukpsc\b/i, /\buksssc\b/i, /\buttarakhand\b/i, /\/uttarakhand\//i] },
    { name: "Chhattisgarh", patterns: [/\bcgpsc\b/i, /\bchhattisgarh\b/i, /\/cg\//i, /\/cgpsc\//i] },
    { name: "Gujarat", patterns: [/\bgpsc\b/i, /\bgsssb\b/i, /\bgujarat\b/i, /\/gujarat\//i] },
    { name: "Maharashtra", patterns: [/\bmpsc\b/i, /\bmaharashtra\b/i, /\bpune\b/i, /\bmumbai\b/i, /\/maharashtra\//i] },
    { name: "Punjab", patterns: [/\bppsc\b/i, /\bpunjab\b/i, /\/punjab\//i] },
    { name: "West Bengal", patterns: [/\bwbpsc\b/i, /\bwest\s+bengal\b/i, /\bkolkata\b/i, /\/west-bengal\//i] },
    { name: "Odisha", patterns: [/\bopsc\b/i, /\bosssc\b/i, /\bodisha\b/i, /\/odisha\//i] },
    { name: "Andhra Pradesh", patterns: [/\bappsc\b/i, /\bandhra\s+pradesh\b/i, /\/andhra-pradesh\//i] },
    { name: "Telangana", patterns: [/\btspsc\b/i, /\btelangana\b/i, /\/telangana\//i] },
    { name: "Tamil Nadu", patterns: [/\btnpsc\b/i, /\btamil\s+nadu\b/i, /\/tamil-nadu\//i] },
    { name: "Karnataka", patterns: [/\bkpsc\b/i, /\bksp\b/i, /\bkarnataka\b/i, /\/karnataka\//i] },
    { name: "Kerala", patterns: [/\bkerala\b/i, /\/kerala\//i] },
    { name: "Assam", patterns: [/\bapsc\b/i, /\bassam\b/i, /\/assam\//i] }
  ];

  for (const rule of stateRules) {
    if (rule.patterns.some(pattern => pattern.test(combined))) {
      return rule.name;
    }
  }

  // Simple string fallbacks
  const lowerCombined = combined.toLowerCase();
  if (lowerCombined.includes("arunachal")) return "Arunachal Pradesh";
  if (lowerCombined.includes("manipur")) return "Manipur";
  if (lowerCombined.includes("meghalaya")) return "Meghalaya";
  if (lowerCombined.includes("mizoram")) return "Mizoram";
  if (lowerCombined.includes("nagaland")) return "Nagaland";
  if (lowerCombined.includes("tripura")) return "Tripura";
  if (lowerCombined.includes("sikkim")) return "Sikkim";
  if (lowerCombined.includes("goa")) return "Goa";
  if (lowerCombined.includes("himachal")) return "Himachal Pradesh";

  return "Central/All India";
}

function isDetailUrl(href) {
  if (!href || !href.startsWith('http')) return false;
  
  // Must be a link on sarkariresult.com
  if (!href.includes('sarkariresult.com')) {
    return false;
  }
  
  const lower = href.toLowerCase();
  
  // Exclude social media and common static pages
  const excludes = [
    'instagram.com', 'facebook.com', 'twitter.com', 'x.com', 't.me', 'telegram.me',
    'whatsapp.com', 'youtube.com', 'threads.net', 'threads.com', 'play.google.com',
    'apps.apple.com', 'contactus', 'about-us', 'terms-and-conditions', 'disclaimer',
    'privacy-policy', 'googlesyndication.com', 'doubleclick.net', 'share.google'
  ];
  if (excludes.some(ex => lower.includes(ex))) {
    return false;
  }

  let path = '';
  try {
    const urlObj = new URL(href);
    path = urlObj.pathname;
  } catch (e) {
    return false;
  }

  // Clean trailing/leading slash
  if (path.endsWith('/')) {
    path = path.slice(0, -1);
  }
  if (path.startsWith('/')) {
    path = path.slice(1);
  }

  // If path is empty, it's homepage
  if (!path) return false;

  // Split path parts
  const parts = path.split('/');
  
  // Exclude category list pages themselves
  const categoryPages = [
    'latestjob', 'admitcard', 'result', 'syllabus', 'answerkey', 'admission',
    'important', 'certificate', 'outsourcing', 'certificateverification',
    'up-scholarship', 'page'
  ];
  if (parts.length === 1 && categoryPages.includes(parts[0])) {
    return false;
  }

  // Exclude generic board index pages (e.g. /sscall/, /upscall/, /bpsc/, /upsssc/)
  // These usually don't have hyphens and are very short (e.g., 'bpsc', 'upsssc', 'rpsc', 'sscall')
  const isArchive = parts[parts.length - 1].endsWith('all') || 
                    (parts.length === 1 && parts[0].length <= 8 && !parts[0].includes('-'));
  if (isArchive) {
    return false;
  }

  return true;
}

function detectCategory(title, href) {
  let cleanHref = href || '';
  try {
    if (cleanHref.startsWith('http')) {
      const urlObj = new URL(cleanHref);
      cleanHref = urlObj.pathname;
    }
  } catch (e) {
    // ignore
  }

  const text = `${title} ${cleanHref}`.toLowerCase();
  
  if (text.includes('admit card') || text.includes('admitcard') || text.includes('exam city') || text.includes('hall ticket')) {
    return 'Admit Card';
  }
  if (text.includes('result') || text.includes('score card') || text.includes('scorecard') || text.includes('merit list') || text.includes('merit-list')) {
    return 'Result';
  }
  if (text.includes('syllabus')) {
    return 'Syllabus';
  }
  if (text.includes('answer key') || text.includes('answerkey') || text.includes('solution')) {
    return 'Answer Key';
  }
  if (text.includes('admission') || text.includes('counseling') || text.includes('counselling')) {
    return 'Admission';
  }
  if (text.includes('certificate') || text.includes('verification')) {
    return 'Certificate Verification';
  }
  if (text.includes('outsourcing') || text.includes('offline')) {
    return 'Outsourcing / Offline Job';
  }
  return 'Latest Job';
}

function parseLinkText(text) {
  let title = text;
  let lastDate = 'अधिसूचना देखें';

  const parts = text.split('|');
  if (parts.length > 1) {
    title = parts[0].trim();
    const lastDatePart = parts[1];
    const match = lastDatePart.match(/(?:last\s+date\s*:?\s*)(.+)/i);
    if (match) {
      lastDate = match[1].trim();
    } else {
      lastDate = lastDatePart.replace(/last\s+date\s*:?/gi, '').trim();
    }
  } else {
    const lastDateIndex = text.toLowerCase().indexOf('last date');
    if (lastDateIndex !== -1) {
      title = text.substring(0, lastDateIndex).trim();
      const lastDatePart = text.substring(lastDateIndex);
      const match = lastDatePart.match(/(?:last\s+date\s*:?\s*)(.+)/i);
      if (match) {
        lastDate = match[1].trim();
      }
    }
  }

  // Clean trailing/leading dashes, colons from title
  title = title.replace(/^[\s\-:|]+|[\s\-:|]+$/g, '').trim();
  
  if (lastDate.toLowerCase().includes('check detail') || lastDate.toLowerCase().includes('check official')) {
    lastDate = 'अधिसूचना देखें';
  }

  return { title, lastDate };
}

function parsePostDate(str) {
  if (!str) return null;
  const monthMatch = str.match(/(\d{1,2})[\s\-/.]*([a-zA-Z]+)[\s\-/.]*(\d{4})/);
  if (monthMatch) {
    const day = parseInt(monthMatch[1], 10);
    const monthStr = monthMatch[2];
    const year = parseInt(monthMatch[3], 10);
    const d = new Date(`${day} ${monthStr} ${year}`);
    if (!isNaN(d.getTime())) return d;
  }
  const numMatch = str.match(/(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})/);
  if (numMatch) {
    const day = parseInt(numMatch[1], 10);
    const month = parseInt(numMatch[2], 10) - 1;
    const year = parseInt(numMatch[3], 10);
    const d = new Date(year, month, day);
    if (!isNaN(d.getTime())) return d;
  }
  const fallback = new Date(str);
  if (!isNaN(fallback.getTime())) return fallback;
  return null;
}

async function scrapeDetailedUrls(pageUrl) {
  try {
    const res = await axios.get(pageUrl, {
      timeout: 10000,
      headers: {
        'User-Agent': getRandomUA(),
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8',
        'Accept-Language': 'en-US,en;q=0.5',
      }
    });

    const $ = cheerio.load(res.data);
    
    let officialApplyUrl = '';
    let officialPdfUrl = '';
    let officialUrl = '';
    let postDate = '';
    let lastDate = '';

    // 1. Extract Post Date with clean regex from whole body & table text
    const fullBodyText = $('body').text();
    const dateRegexMatch = fullBodyText.match(/Post Date\s*\/?\s*Update\s*:?\s*([0-9]{1,2}\s+[a-zA-Z]+\s+[0-9]{4}(?:\s*\|?\s*[0-9]{1,2}[:\s][0-9]{2}\s*(?:AM|PM)?)?)/i) ||
                           fullBodyText.match(/Post Date\s*:?\s*([0-9]{1,2}\s+[a-zA-Z]+\s+[0-9]{4})/i) ||
                           fullBodyText.match(/Post Date\s*\/?\s*Update\s*:?\s*([0-9]{1,2}[-/][0-9]{1,2}[-/][0-9]{4})/i);
    if (dateRegexMatch) {
      postDate = dateRegexMatch[1].trim();
    } else {
      $('tr, li, p, td').each((i, el) => {
        if (postDate) return;
        const text = $(el).text();
        if (text.includes('Post Date / Update') || text.includes('Post Date:')) {
          const val = $(el).find('td').last().text().trim();
          if (val && /\d{1,2}/.test(val)) {
            postDate = val;
          } else {
            const parts = text.split(':');
            if (parts.length > 1) {
              postDate = parts.slice(1).join(':').trim();
            }
          }
        }
      });
    }

    if (postDate) {
      postDate = postDate.replace(/[\s\-:|]+/g, ' ').trim();
    }

    // 2. Extract authentic lastDate (End Date) from Table / List / Body
    $('tr, li, p, td').each((i, el) => {
      if (lastDate) return;
      const text = $(el).text().trim();
      const lower = text.toLowerCase();
      if (
        lower.includes('last date for apply') ||
        lower.includes('last date to apply') ||
        lower.includes('last date apply') ||
        lower.includes('registration last date') ||
        lower.includes('application last date') ||
        lower.includes('apply online last date') ||
        lower.includes('closing date') ||
        lower.includes('last date :') ||
        lower.includes('last date:')
      ) {
        const lastDatePattern = /(?:last\s*date[^\d\n]{0,35}|apply\s*(?:online\s*)?till[^\d\n]{0,35}|deadline[^\d\n]{0,35}|closing\s*date[^\d\n]{0,35})(\d{1,2}[-/.]\d{1,2}[-/.]\d{4}|\d{1,2}\s+(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+\d{4})/i;
        const targetMatch = text.match(lastDatePattern);
        if (targetMatch && targetMatch[1]) {
          lastDate = targetMatch[1].trim();
        } else {
          const dateMatch = text.match(/\b\d{1,2}[-/.]\d{1,2}[-/.]\d{4}\b/);
          if (dateMatch) {
            lastDate = dateMatch[0];
          } else {
            const wordDateMatch = text.match(/\b\d{1,2}\s+(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+\d{4}\b/i);
            if (wordDateMatch) {
              lastDate = wordDateMatch[0];
            }
          }
        }
      }
    });

    if (!lastDate) {
      const bodyText = $('body').text();
      const dateRegex = /\b\d{1,2}[-/.]\d{1,2}[-/.]\d{4}\b/g;
      const wordDateRegex = /\b(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]* \d{1,2},? \d{4}\b/gi;
      const lastDateMatch = bodyText.match(/(?:last\s+date|apply\s+till|deadline|closing\s+date)[^\n]{0,50}/i);
      if (lastDateMatch) {
        const lineText = lastDateMatch[0];
        const match = dateRegex.exec(lineText);
        if (match) {
          lastDate = match[0];
        } else {
          const wordMatch = wordDateRegex.exec(lineText);
          if (wordMatch) {
            lastDate = wordMatch[0];
          }
        }
      }
    }

    // 3. Extract direct official links specifically from the "Important Links" table
    const isCompetitorDomain = (url = '') => {
      if (!url) return false;
      const lower = url.toLowerCase();
      return (
        lower.includes('sarkariresult') ||
        lower.includes('sarkari-result') ||
        lower.includes('freejobalert') ||
        lower.includes('sarkariexam') ||
        lower.includes('jobalerts')
      );
    };

    const excludes = [
      'instagram.com', 'facebook.com', 'twitter.com', 'x.com', 't.me', 'telegram.me',
      'whatsapp.com', 'youtube.com', 'threads.net', 'threads.com', 'play.google.com',
      'apps.apple.com', 'itunes.apple.com', 'contactus', 'about-us', 'terms-and-conditions', 'disclaimer',
      'privacy-policy', 'googlesyndication.com', 'doubleclick.net', 'share.google'
    ];

    $('table').each((i, tbl) => {
      $(tbl).find('tr').each((rIdx, tr) => {
        const rowCells = $(tr).find('td, th');
        if (rowCells.length < 2) return;

        const labelText = $(rowCells[0]).text().replace(/\s+/g, ' ').trim().toLowerCase();
        const actionCell = $(rowCells[rowCells.length - 1]);

        actionCell.find('a').each((aIdx, a) => {
          let href = ($(a).attr('href') || '').trim();
          if (!href || href.startsWith('javascript:') || href === '#') return;
          if (excludes.some(ex => href.toLowerCase().includes(ex))) return;

          // Catch tool URLs → redirect to our own tools page
          if (
            (href.toLowerCase().includes('tool') || href.toLowerCase().includes('resize') || href.toLowerCase().includes('compress') || href.toLowerCase().includes('crop') || href.toLowerCase().includes('convert') || href.toLowerCase().includes('age')) &&
            isCompetitorDomain(href)
          ) {
            return;
          }

          // 1. Row: Apply Online / Online Form / Registration
          if (
            labelText.includes('apply online') ||
            labelText.includes('online apply') ||
            labelText === 'apply online' ||
            labelText.includes('online form') ||
            labelText.includes('apply link') ||
            labelText.includes('registration')
          ) {
            if (!officialApplyUrl && !isCompetitorDomain(href)) {
              officialApplyUrl = href;
            }
          }

          // 2. Row: Download Result / Score Card / Merit List / Cutoff
          if (
            labelText.includes('result') ||
            labelText.includes('score card') ||
            labelText.includes('merit list') ||
            labelText.includes('cut off') ||
            labelText.includes('cutoff')
          ) {
            if (!officialApplyUrl && !isCompetitorDomain(href)) {
              officialApplyUrl = href;
            }
            if (!officialPdfUrl && href.toLowerCase().endsWith('.pdf') && !isCompetitorDomain(href)) {
              officialPdfUrl = href;
            }
          }

          // 3. Row: Download Admit Card / Hall Ticket / Exam City Details
          if (
            labelText.includes('admit card') ||
            labelText.includes('hall ticket') ||
            labelText.includes('call letter') ||
            labelText.includes('exam city') ||
            labelText.includes('city details') ||
            labelText.includes('exam date')
          ) {
            if (!officialApplyUrl && !isCompetitorDomain(href)) {
              officialApplyUrl = href;
            }
            if (!officialPdfUrl && href.toLowerCase().endsWith('.pdf') && !isCompetitorDomain(href)) {
              officialPdfUrl = href;
            }
          }

          // 4. Row: Answer Key / Objection Tracker
          if (
            labelText.includes('answer key') ||
            labelText.includes('answer-key') ||
            labelText.includes('objection')
          ) {
            if (!officialApplyUrl && !isCompetitorDomain(href)) {
              officialApplyUrl = href;
            }
            if (!officialPdfUrl && href.toLowerCase().endsWith('.pdf') && !isCompetitorDomain(href)) {
              officialPdfUrl = href;
            }
          }

          // 5. Row: Download Notification / Exam Notice / PDF
          if (
            labelText.includes('notification') ||
            labelText.includes('exam notice') ||
            labelText.includes('advertisement') ||
            labelText.includes('download pdf') ||
            labelText.includes('download details')
          ) {
            if (!officialPdfUrl && !isCompetitorDomain(href)) {
              officialPdfUrl = href;
            }
          }

          // 6. Row: Official Website / Portal
          if (
            labelText.includes('official website') ||
            labelText.includes('official portal') ||
            labelText.includes('board website') ||
            labelText === 'official website'
          ) {
            if (!officialUrl && !isCompetitorDomain(href)) {
              officialUrl = href;
            }
          }
        });
      });
    });

    // Fallback search across all page anchors for official gov/nic domains (never competitor links)
    if (!officialUrl) {
      $('a').each((i, el) => {
        const href = ($(el).attr('href') || '').trim();
        if (!href || href.startsWith('javascript:') || isCompetitorDomain(href)) return;
        const lowerHref = href.toLowerCase();
        if (excludes.some(ex => lowerHref.includes(ex))) return;

        if ((lowerHref.includes('.gov.in') || lowerHref.includes('.nic.in') || lowerHref.includes('.ac.in') || lowerHref.includes('.edu.in')) && !isCompetitorDomain(href)) {
          officialUrl = href;
        }
      });
    }

    // 4. Extract vacancy details tables text
    let detailsText = '';
    $('table').each((tIdx, el) => {
      $(el).find('tr').each((rIdx, trEl) => {
        const rowText = $(trEl).text().toLowerCase();
        
        // Skip social media/app links rows
        if (
          rowText.includes('telegram') || 
          rowText.includes('whatsapp') || 
          rowText.includes('mobile app') || 
          rowText.includes('android app') || 
          rowText.includes('apple ios app') ||
          rowText.includes('join sarkari') ||
          rowText.includes('itunes.apple.com') ||
          rowText.includes('play.google.com') ||
          rowText.includes('facebook.com') ||
          rowText.includes('twitter.com') ||
          rowText.includes('instagram.com') ||
          rowText.includes('youtube.com') ||
          rowText.includes('sarkariresult.com/app')
        ) {
          return;
        }

        const rowCells = [];
        $(trEl).find('td, th').each((cIdx, tdEl) => {
          let cellText = $(tdEl).text().trim().replace(/\s+/g, ' ');
          
          // Extract and resolve links in this cell
          const cellLinks = [];
          $(tdEl).find('a').each((aIdx, aEl) => {
            const href = $(aEl).attr('href');
            if (href && !href.startsWith('javascript:')) {
              const baseUrl = 'https://www.sarkariresult.com';
              let resolvedHref = href.startsWith('http') 
                ? href 
                : (href.startsWith('/') ? `${baseUrl}${href}` : `${baseUrl}/${href}`);
              
              const lower = resolvedHref.toLowerCase();
              
              // Skip promotional / third-party brand links entirely
              if (
                lower.includes('telegram') ||
                lower.includes('whatsapp') ||
                lower.includes('itunes.apple.com') ||
                lower.includes('play.google.com') ||
                lower.includes('facebook') ||
                lower.includes('twitter') ||
                lower.includes('instagram') ||
                lower.includes('youtube.com') ||
                lower.includes('sarkariresult.com/app')
              ) {
                return;
              }

              if (
                (lower.includes('sarkariresult') || lower.includes('freejobalert') || lower.includes('ilovepdf') || lower.includes('imageresizer') || lower.includes('pdfresizer')) &&
                (lower.includes('tool') || lower.includes('resize') || lower.includes('compress') || lower.includes('crop') || lower.includes('convert') || lower.includes('age'))
              ) {
                resolvedHref = '/tools';
              } else if (lower.includes('sarkariresult') || lower.includes('freejobalert') || lower.includes('sarkari-result') || lower.includes('sarkariexam') || lower.includes('jobalerts')) {
                // Block ALL competitor links — don't add to cellLinks
                return;
              }
              
              cellLinks.push(resolvedHref);
            }
          });
          
          if (cellLinks.length > 0) {
            cellText += ` (Link: ${cellLinks.join(', ')})`;
          }
          
          // Clean cell text from third-party tools branding
          cellText = cellText
            .replace(/sarkari\s*result\s*tools?/gi, 'Student Utility Tools')
            .replace(/sarkari\s*result\s*(?:image|photo|signature|document)?\s*(?:resizer|compressor|cropper|maker|tool)/gi, 'Student Utility Tools')
            .replace(/sarkari\s*(?:image|photo|signature|document)?\s*(?:resizer|compressor|cropper|maker|tool)/gi, 'Student Utility Tools')
            .replace(/sarkariresult\s*(?:image|photo|signature|document)?\s*(?:resizer|compressor|cropper|maker|tool)/gi, 'Student Utility Tools')
            .replace(/\bphoto\s*resizer\b/gi, 'Student Utility Tools')
            .replace(/\bsignature\s*cropper\b/gi, 'Student Utility Tools');

          rowCells.push(cellText);
        });
        
        if (rowCells.length > 0) {
          detailsText += rowCells.join(' | ') + '\n';
        }
      });
      detailsText += '\n';
    });

    if (!detailsText || detailsText.trim().length < 100) {
      const container = $('.entry-content, #content, .post, article, main, body');
      container.find('h1, h2, h3, h4, h5, p, li, tr, div').each((i, el) => {
        const text = $(el).text().replace(/\s+/g, ' ').trim();
        if (text && text.length > 20 && !detailsText.includes(text)) {
          detailsText += text + '\n';
        }
      });
    }

    detailsText = detailsText.trim();
    detailsText = cleanDetailsText(detailsText);

    return { postDate, lastDate, officialUrl, officialPdfUrl, officialApplyUrl, detailsText };
  } catch (err) {
    console.error('[LiveAlert Scraper] Detail scrape failed for', pageUrl, err.message);
    return { postDate: '', lastDate: '', officialUrl: '', officialPdfUrl: '', officialApplyUrl: '' };
  }
}

function stripSarkariResultMentionsAndLinks(str = '', title = '', boardName = '') {
  if (!str || typeof str !== 'string') return str;

  let cleaned = str;

  // 1. Remove Source Link rows entirely
  cleaned = cleaned.replace(/^.*(?:source\s*link|source\s*url|source\s*:).*$/gim, '');

  // 2. Replace raw competitor URLs with authentic government portal or /job-alerts
  cleaned = cleaned.replace(/https?:\/\/(?:www\.)?(?:sarkariresult|freejobalert|sarkariexam|jobalerts|rojgarresult)\.com[^\s"'\)<>]*/gi, () => {
    return resolveOfficialGovtPortal(title, boardName, '');
  });

  // 3. Remove/replace text mentions & brand phrases
  cleaned = cleaned
    .replace(/sarkari\s*result\s*official\s*(?:website|app|portal|tools?)/gi, 'Official Government Portal')
    .replace(/sarkari\s*result\s*(?:tools?|resizer|cropper|compressor)/gi, 'Student Utility Tools')
    .replace(/sarkari\s*result/gi, 'Official Portal')
    .replace(/sarkariresult/gi, 'Official Portal')
    .replace(/sarkari\s*resut/gi, 'Official Portal')
    .replace(/sarkari\s*reult/gi, 'Official Portal')
    .replace(/freejobalert/gi, 'Official Portal')
    .replace(/sarkariexam/gi, 'Official Portal')
    .replace(/rojgarresult/gi, 'Official Portal');

  return cleaned;
}

function cleanDetailsText(text) {
  if (!text) return '';
  const lowerAll = text.toLowerCase();
  if (
    lowerAll.includes('menu home latest job') ||
    lowerAll.includes('powered by wordpress') ||
    lowerAll.includes('username or email address') ||
    lowerAll.includes('wp_attempt_focus') ||
    lowerAll.includes('lost your password')
  ) {
    return '';
  }

  const lines = text.split('\n');
  const cleanedLines = [];

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;

    const lower = trimmed.toLowerCase();
    
    // 1. Drop competitor promotional / social / app rows completely
    if (
      lower.includes('join sarkari') ||
      lower.includes('telegram') ||
      lower.includes('whatsapp') ||
      lower.includes('t.me/') ||
      lower.includes('whatsapp.com/channel') ||
      lower.includes('android app') ||
      lower.includes('apple ios app') ||
      lower.includes('mobile app') ||
      lower.includes('play.google.com') ||
      lower.includes('itunes.apple.com') ||
      lower.includes('registered trademark') ||
      lower.includes('intellectual property') ||
      lower.includes('application no. 4531613') ||
      lower.includes('since 2012') ||
      lower.includes('welcome to this official website') ||
      lower.includes('for feedback / advertising') ||
      lower.includes('support@sarkariresult') ||
      lower.includes('for the latest updates on sarkari') ||
      lower.includes('www.sarkariresult.com') || 
      lower.includes('sarkariresult®') || 
      lower.includes('sarkariresult.com/') || 
      lower.includes('sarkari result official') ||
      lower.includes('visit sarkariresult.com') ||
      lower.includes('freejobalert.com') ||
      lower.includes('sarkariexam.com')
    ) {
      continue;
    }

    // 2. Check if this row is a tools row -> convert to our internal /tools
    const isToolsRow = lower.includes('resizer') || lower.includes('compressor') || lower.includes('cropper') || 
                       lower.includes('maker') || lower.includes('age calculator') || lower.includes('pdf tools') || 
                       lower.includes('resume cv') || lower.includes('signature crop') || lower.includes('photo resize') ||
                       (lower.includes('link:') && (lower.includes('tools') || lower.includes('resize') || lower.includes('compress')));

    if (isToolsRow) {
      cleanedLines.push('Student Utility Tools: Photo Resizer, Signature Cropper, Age Calculator, PDF Compressor (Link: /tools)');
      continue;
    }

    // 3. Clean any remaining bad strings inside the line
    let cleanedLine = stripSarkariResultMentionsAndLinks(trimmed);
    cleanedLine = cleanedLine.replace(/\s*\(Link:\s*\)/gi, '').trim();

    if (cleanedLine) {
      cleanedLines.push(cleanedLine);
    }
  }

  return stripSarkariResultMentionsAndLinks(cleanedLines.join('\n'));
}

function extractDomainFromUrl(url = '') {
  if (!url || typeof url !== 'string' || !url.startsWith('http')) return '';
  try {
    const u = new URL(url);
    return `${u.protocol}//${u.host}`;
  } catch (e) {
    return '';
  }
}

async function scrapeArticleOfficialLinks(articleUrl) {
  if (!articleUrl || typeof articleUrl !== 'string' || !articleUrl.startsWith('http')) {
    return { applyUrl: '', pdfUrl: '', webUrl: '' };
  }

  try {
    const res = await axios.get(articleUrl, {
      timeout: 8000,
      headers: {
        'User-Agent': getRandomUA(),
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8'
      }
    });

    const $ = cheerio.load(res.data);
    let applyUrl = '';
    let pdfUrl = '';
    let webUrl = '';

    const isCompetitor = (url = '') => {
      if (!url || typeof url !== 'string') return true;
      const lower = url.toLowerCase();
      return (
        !lower.startsWith('http') ||
        lower.includes('sarkariresult') ||
        lower.includes('freejobalert') ||
        lower.includes('sarkariexam') ||
        lower.includes('jobalerts') ||
        lower.includes('digitalhomeblog.in') ||
        lower.includes('facebook.com') ||
        lower.includes('twitter.com') ||
        lower.includes('t.me') ||
        lower.includes('telegram.me') ||
        lower.includes('whatsapp.com') ||
        lower.includes('instagram.com') ||
        lower.includes('youtube.com') ||
        lower.includes('threads.net') ||
        lower.includes('play.google.com')
      );
    };

    $('article, .entry-content, main, table').find('a').each((i, el) => {
      const href = ($(el).attr('href') || '').trim();
      if (!href || isCompetitor(href)) return;

      const aText = $(el).text().replace(/\s+/g, ' ').trim().toLowerCase();
      const parentText = $(el).parent().text().replace(/\s+/g, ' ').trim().toLowerCase();
      const combined = `${aText} ${parentText}`;

      // 1. Apply Online
      if (
        (combined.includes('apply online') ||
         combined.includes('online application') ||
         combined.includes('registration') ||
         combined.includes('online form') ||
         aText === 'apply' ||
         aText === 'apply online') &&
        !combined.includes('offline')
      ) {
        if (!applyUrl) applyUrl = href;
      }

      // 2. Notification PDF / Notice
      if (
        combined.includes('notification') ||
        combined.includes('advertisement') ||
        combined.includes('advt') ||
        combined.includes('notice') ||
        combined.includes('rule book') ||
        combined.includes('rulebook') ||
        href.toLowerCase().endsWith('.pdf')
      ) {
        if (!pdfUrl) pdfUrl = href;
      }

      // 3. Official Website
      if (
        combined.includes('official website') ||
        combined.includes('official portal') ||
        combined.includes('board website') ||
        combined.includes('commission website')
      ) {
        if (!webUrl) webUrl = href;
      }
    });

    // If webUrl is missing, derive it from pdfUrl or applyUrl if valid domain
    if (!webUrl) {
      if (pdfUrl && !isCompetitor(pdfUrl)) {
        webUrl = extractDomainFromUrl(pdfUrl);
      } else if (applyUrl && !isCompetitor(applyUrl) && !applyUrl.includes('google.com/forms')) {
        webUrl = extractDomainFromUrl(applyUrl);
      }
    }

    if (!applyUrl && webUrl) {
      applyUrl = webUrl;
    }

    return { applyUrl, pdfUrl, webUrl };
  } catch (err) {
    return { applyUrl: '', pdfUrl: '', webUrl: '' };
  }
}

async function scrapeStateHubFeeds() {
  console.log('[Multi-State Scraper] Ingesting state-level vacancies from official state commission hubs...');
  let savedCount = 0;

  // 🛡️ High-Priority Scraper Queue: Mass Indian state & central feeds executed first
  const STATE_TARGETS = [
    // 1. Primary Mass State Hubs (UPSSSC, BSSC, JSSC, State PSCs)
    { state: 'Uttar Pradesh', url: 'https://www.freejobalert.com/up-government-jobs/', max: 15 },
    { state: 'Bihar', url: 'https://www.freejobalert.com/bihar-government-jobs/', max: 15 },
    { state: 'Jharkhand', url: 'https://www.freejobalert.com/jharkhand-government-jobs/', max: 12 },
    { state: 'Delhi', url: 'https://www.freejobalert.com/delhi-government-jobs/', max: 15 },
    { state: 'Rajasthan', url: 'https://www.freejobalert.com/rajasthan-government-jobs/', max: 12 },
    { state: 'Madhya Pradesh', url: 'https://www.freejobalert.com/mp-government-jobs/', max: 12 },
    { state: 'Haryana', url: 'https://www.freejobalert.com/haryana-government-jobs/', max: 12 },

    // 2. Additional Sovereign States & Regions
    { state: 'Andhra Pradesh', url: 'https://www.freejobalert.com/ap-government-jobs/', max: 10 },
    { state: 'Arunachal Pradesh', url: 'https://www.freejobalert.com/arunachal-pradesh-government-jobs/', max: 8 },
    { state: 'Assam', url: 'https://www.freejobalert.com/assam-government-jobs/', max: 10 },
    { state: 'Chhattisgarh', url: 'https://www.freejobalert.com/chhattisgarh-government-jobs/', max: 10 },
    { state: 'Goa', url: 'https://www.freejobalert.com/goa-government-jobs/', max: 8 },
    { state: 'Gujarat', url: 'https://www.freejobalert.com/gujarat-government-jobs/', max: 10 },
    { state: 'Himachal Pradesh', url: 'https://www.freejobalert.com/hp-government-jobs/', max: 10 },
    { state: 'Karnataka', url: 'https://www.freejobalert.com/karnataka-government-jobs/', max: 10 },
    { state: 'Kerala', url: 'https://www.freejobalert.com/kerala-government-jobs/', max: 10 },
    { state: 'Maharashtra', url: 'https://www.freejobalert.com/maharashtra-government-jobs/', max: 12 },
    { state: 'Manipur', url: 'https://www.freejobalert.com/manipur-government-jobs/', max: 8 },
    { state: 'Meghalaya', url: 'https://www.freejobalert.com/meghalaya-government-jobs/', max: 8 },
    { state: 'Mizoram', url: 'https://www.freejobalert.com/mizoram-government-jobs/', max: 8 },
    { state: 'Nagaland', url: 'https://www.freejobalert.com/nagaland-government-jobs/', max: 8 },
    { state: 'Odisha', url: 'https://www.freejobalert.com/odisha-government-jobs/', max: 10 },
    { state: 'Punjab', url: 'https://www.freejobalert.com/punjab-government-jobs/', max: 10 },
    { state: 'Sikkim', url: 'https://www.freejobalert.com/sikkim-government-jobs/', max: 8 },
    { state: 'Tamil Nadu', url: 'https://www.freejobalert.com/tn-government-jobs/', max: 10 },
    { state: 'Telangana', url: 'https://www.freejobalert.com/telangana-government-jobs/', max: 10 },
    { state: 'Tripura', url: 'https://www.freejobalert.com/tripura-government-jobs/', max: 8 },
    { state: 'Uttarakhand', url: 'https://www.freejobalert.com/uttarakhand-government-jobs/', max: 10 },
    { state: 'West Bengal', url: 'https://www.freejobalert.com/wb-government-jobs/', max: 10 },

    // Union Territories
    { state: 'Jammu & Kashmir', url: 'https://www.freejobalert.com/jk-government-jobs/', max: 8 },
    { state: 'Chandigarh', url: 'https://www.freejobalert.com/chandigarh-government-jobs/', max: 8 }
  ];

  for (const target of STATE_TARGETS) {
    try {
      const res = await axios.get(target.url, {
        timeout: 10000,
        headers: {
          'User-Agent': getRandomUA(),
          'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8'
        }
      });

      const $ = cheerio.load(res.data);
      let pageCount = 0;

      const rows = $('table.latjn tr, table tr').toArray();
      for (const el of rows) {
        if (pageCount >= target.max) break;
        const tds = $(el).find('td');
        if (tds.length >= 4) {
          const postDateStr = $(tds[0]).text().trim();
          let rawBoard = $(tds[1]).text().trim();
          const rawPostName = $(tds[2]).text().trim();
          const qualification = $(tds[3]).text().trim();
          const lastDateStr = tds.length >= 6 ? $(tds[5]).text().trim() : (tds.length >= 5 ? $(tds[4]).text().trim() : '');
          const rawLink = $(el).find('a').attr('href') || '';

          if (!rawBoard || !rawPostName || rawBoard.includes('Recruitment Board') || postDateStr.includes('Post Date')) {
            continue;
          }

          // Clean board name from repetitive vacancy/announcement strings
          rawBoard = rawBoard.split('Vacancy')[0].split('Recruitment')[0].split('-')[0].trim();
          const boardName = rawBoard.replace(/\s+/g, ' ').trim() || `${target.state} Board`;
          const postName = rawPostName.replace(/\s+/g, ' ').trim();

          const cleanTitle = sanitizeAndDeduplicateTitle(`${boardName} ${postName}`, { appendRecruitment: true, year: '2026', maxLen: 85 });

          // Parse Dates
          const parsedDate = parseIndianDate(postDateStr) || new Date();

          // Strict Freshness Gate: Only ingest fresh vacancies posted within the last 7 days / today onwards
          const sevenDaysAgo = new Date();
          sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);
          if (parsedDate && parsedDate < sevenDaysAgo) {
            continue; // Ignore old historical/archived vacancies
          }

          // Strict Deadline Gate: Must have an active future deadline
          if (lastDateStr) {
            const deadline = parseIndianDate(lastDateStr);
            if (deadline && deadline < new Date()) {
              continue; // Deadline has already passed
            }
          }

          // Expiry & Year Check
          if (isOldOrExpiredAlert(cleanTitle, parsedDate, lastDateStr, 'Latest Job')) {
            continue;
          }

          // Check if already in DB (by sourceUrl or cleanTitle)
          const uniqueKey = rawLink || `state-${target.state}-${boardName}-${postName}`.toLowerCase().replace(/[^a-z0-9]+/g, '-');
          const existing = await LiveAlert.findOne({
            $or: [
              { sourceUrl: uniqueKey },
              { title: cleanTitle }
            ]
          });

          if (existing) {
            continue;
          }

          // Deep Scrape Official Links directly from the vacancy article page
          let extracted = { applyUrl: '', pdfUrl: '', webUrl: '' };
          if (rawLink && rawLink.startsWith('http')) {
            extracted = await scrapeArticleOfficialLinks(rawLink);
          }

          // Resolve Official Govt Portal URL (100% official gov.in/nic.in/edu.in/ac.in)
          const officialWebUrl = resolveOfficialGovtPortal(cleanTitle, boardName, extracted.webUrl, target.state);
          const officialApplyUrl = extracted.applyUrl || officialWebUrl;
          const officialPdfUrl = extracted.pdfUrl || officialWebUrl;

          const detailsText = [
            `Organization: ${boardName}`,
            `Post Name: ${postName}`,
            `Total Vacancies / Qualification: ${qualification || 'Check Official Notification'}`,
            `Application Last Date: ${lastDateStr || 'Refer Official Portal'}`,
            `State: ${target.state}`,
            `Category: Latest Job`,
            `Official Govt Portal: ${officialWebUrl}`,
            `Direct Apply Link: ${officialApplyUrl}`
          ].join('\n');

          const isOfflineJob = Boolean(
            cleanTitle.toLowerCase().includes('offline') ||
            postName.toLowerCase().includes('offline') ||
            qualification.toLowerCase().includes('offline') ||
            (!extracted.applyUrl && extracted.pdfUrl)
          );

          const createdAlert = await LiveAlert.create({
            title: cleanTitle,
            boardName,
            sourceUrl: uniqueKey,
            lastDate: lastDateStr,
            parsedPostDate: parsedDate,
            officialUrl: officialWebUrl,
            officialApplyUrl: officialApplyUrl,
            officialPdfUrl: officialPdfUrl,
            source: 'Official Portal',
            state: target.state,
            category: detectCategory(cleanTitle, uniqueKey) || 'Latest Job',
            detailsText,
            isOffline: isOfflineJob,
            isGlobal: false,
            isIndexable: true,
            indexingPriority: calculateIndexingPriority(cleanTitle, boardName, target.state),
            status: 'active'
          });

          if (createdAlert && createdAlert.indexingPriority === 'URGENT' && createdAlert.slug) {
            try {
              const { sendPushNotification } = require('../../shared/services/pushNotificationService');
              sendPushNotification({
                _id: createdAlert._id,
                title: createdAlert.title,
                slug: createdAlert.slug,
                boardName: createdAlert.boardName,
                category: createdAlert.category,
                urlType: 'alert',
                excerpt: `${createdAlert.boardName} (${createdAlert.state}): Last Date ${createdAlert.lastDate || 'Check Official Notice'}. Click for Direct Apply Link.`
              }, { isAuto: true }).catch(() => {});
            } catch (pushErr) {}
          }

          if (createdAlert && createdAlert.indexingPriority === 'URGENT') {
            try {
              const { generateWebStoryForLiveAlert } = require('../posts/webstory.service');
              generateWebStoryForLiveAlert(createdAlert).catch(() => {});
            } catch (wsErr) {}
          }

          savedCount++;
          pageCount++;
          console.log(`[Multi-State Scraper] Ingested ${target.state} alert: "${cleanTitle}" -> Portal: ${officialWebUrl} | Apply: ${officialApplyUrl}`);
        }
      }

      // 250ms non-blocking pause between state pages
      await sleep(250);
    } catch (stateErr) {
      console.warn(`[Multi-State Scraper] State ${target.state} notice:`, stateErr.message);
    }
  }

  console.log(`[Multi-State Scraper] Ingested ${savedCount} fresh state-level alerts.`);
  return savedCount;
}

async function scrapeOfflineVacancies() {
  console.log('[Offline Form Scraper] Starting offline vacancies scrape...');
  let savedCount = 0;
  try {
    const res = await axios.get('https://www.freejobalert.com', {
      headers: { 'User-Agent': getRandomUA() },
      timeout: 12000
    });
    const $ = cheerio.load(res.data);
    const offlineItems = [];
    $('a').each((i, el) => {
      const text = $(el).text().trim();
      const href = $(el).attr('href');
      if (text.toLowerCase().includes('offline') && href && href.includes('/articles/')) {
        offlineItems.push({ title: text, url: href });
      }
    });

    console.log(`[Offline Form Scraper] Found ${offlineItems.length} candidate offline articles`);

    for (const item of offlineItems) {
      try {
        const cleanTitle = sanitizeAndDeduplicateTitle(item.title);
        const existing = await LiveAlert.findOne({
          $or: [
            { title: cleanTitle },
            { sourceUrl: item.url }
          ]
        });

        if (existing) {
          if (!existing.isOffline) {
            existing.isOffline = true;
            existing.category = 'Offline Form';
            await existing.save();
          }
          continue;
        }

        const artRes = await axios.get(item.url, {
          headers: { 'User-Agent': getRandomUA() },
          timeout: 10000
        });
        const $art = cheerio.load(artRes.data);

        let org = '';
        let lastDate = '';
        let location = '';
        let address = '';

        $art('table tr').each((_, tr) => {
          const rowText = $art(tr).text().trim().replace(/\s+/g, ' ');
          if (/Organisation|Organization/i.test(rowText) && !org) {
            org = rowText.replace(/^Organisation\s*[:\-]?/i, '').trim();
          }
          if (/Last Date/i.test(rowText) && !lastDate) {
            const m = rowText.match(/([0-9]{1,2}\s+[a-zA-Z]+\s+[0-9]{4}|[0-9]{1,2}[\/\-][0-9]{1,2}[\/\-][0-9]{4})/);
            if (m) lastDate = m[1];
          }
          if (/Location/i.test(rowText) && !location) {
            location = rowText.replace(/^Location\s*[:\-]?/i, '').trim();
          }
          if (/Address|Send Application/i.test(rowText) && !address) {
            address = rowText.replace(/^Address\s*[:\-]?/i, '').trim();
          }
        });

        let pdfUrl = '';
        let applyUrl = '';
        $art('table a, .entry-content a, a').each((_, el) => {
          const text = $art(el).text().trim().toLowerCase();
          const href = $art(el).attr('href') || '';
          if (href.includes('freejobalert.com') || href.includes('slate.freejobalert') || href === '#') return;
          if ((text.includes('notification') || text.includes('application form') || href.endsWith('.pdf')) && !pdfUrl) {
            pdfUrl = href;
          }
          if ((text.includes('official website') || text.includes('website')) && !applyUrl) {
            applyUrl = href;
          }
        });

        const boardName = extractBoardName(cleanTitle) || (org ? org.split('–')[0].split(',')[0].trim() : 'Govt Department');
        const parsedPostDate = new Date();

        await LiveAlert.create({
          title: cleanTitle,
          boardName,
          lastDate: lastDate || 'Refer Notification',
          postDate: new Date().toLocaleDateString('en-IN'),
          parsedPostDate,
          officialUrl: applyUrl || 'https://www.india.gov.in',
          officialApplyUrl: applyUrl || '',
          officialPdfUrl: pdfUrl || '',
          source: 'Official Portal',
          sourceUrl: item.url,
          state: location || 'All India',
          category: 'Offline Form',
          detailsText: `Board: ${boardName}\nLocation: ${location || 'All India'}\nLast Date: ${lastDate || 'Refer Notification'}\nOfficial PDF: ${pdfUrl}\nPostal Address: ${address || location}`,
          isOffline: true,
          isGlobal: false,
          isIndexable: true,
          indexingPriority: calculateIndexingPriority(cleanTitle, boardName, 'Offline Form'),
          offlineAddress: address || location || '',
          status: 'active'
        });

        savedCount++;
        console.log(`[Offline Form Scraper] Ingested offline alert: "${cleanTitle}"`);
        await sleep(300);
      } catch (itemErr) {
        console.warn(`[Offline Form Scraper] Error scraping article ${item.url}:`, itemErr.message);
      }
    }
  } catch (err) {
    console.error('[Offline Form Scraper] Failed:', err.message);
  }
  console.log(`[Offline Form Scraper] Finished. Ingested ${savedCount} offline alerts.`);
  return savedCount;
}

async function scrapeFeeds() {
  console.log('[LiveAlert Scraper] Starting multi-source DOM scraping (1-week fresh gate active)...');
  
  // Clean up any old listings from other sources & prune ONLY records older than 60 days (AGENTS.md Sec 8 & 18: never 410 recently expired jobs)
  const sevenDaysAgo = new Date();
  sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);
  const sixtyDaysAgo = new Date();
  sixtyDaysAgo.setDate(sixtyDaysAgo.getDate() - 60);
  await LiveAlert.deleteMany({
    $or: [
      { source: { $nin: ['SarkariResult', 'Official Portal'] } },
      {
        status: { $in: ['expired', 'archived'] },
        updatedAt: { $lt: sixtyDaysAgo }
      },
      {
        createdAt: { $lt: sixtyDaysAgo },
        parsedPostDate: { $lt: sixtyDaysAgo }
      }
    ]
  });

  let totalSaved = 0;
  const listLinks = [];

  const targets = [
    { url: 'https://www.sarkariresult.com/', max: 120 },
    { url: 'https://www.sarkariresult.com/result/', max: 60, defaultCategory: 'Result' },
    { url: 'https://www.sarkariresult.com/admitcard/', max: 60, defaultCategory: 'Admit Card' },
    { url: 'https://www.sarkariresult.com/latestjob/', max: 60, defaultCategory: 'Latest Job' },
    { url: 'https://www.sarkariresult.com/answerkey/', max: 40, defaultCategory: 'Answer Key' },
    { url: 'https://www.sarkariresult.com/syllabus/', max: 40, defaultCategory: 'Syllabus' },
    { url: 'https://www.sarkariresult.com/admission/', max: 40, defaultCategory: 'Admission' },
    { url: 'https://www.sarkariresult.com/important/', max: 30 },
    { url: 'https://www.sarkariresult.com/certificate/', max: 30 },
    { url: 'https://www.sarkariresult.com/outsourcing/', max: 30 }
  ];

  for (const target of targets) {
    const targetUrl = target.url;
    const maxLinks = target.max || 50;
    try {
      console.log(`[LiveAlert Scraper] Fetching target list: ${targetUrl}`);
      const res = await axios.get(targetUrl, {
        timeout: 15000,
        headers: {
          'User-Agent': getRandomUA(),
          'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8',
          'Accept-Language': 'en-US,en;q=0.5',
        }
      });
      
      const $ = cheerio.load(res.data);
      let pageLinksCount = 0;
      
      $('a').each((i, el) => {
        if (pageLinksCount >= maxLinks) return false;
        const href = $(el).attr('href') || '';
        const rawText = $(el).text().trim();
        if (href && rawText && rawText.length > 3) {
          const fullHref = href.startsWith('http') 
            ? href 
            : (href.startsWith('/') ? `https://www.sarkariresult.com${href}` : `https://www.sarkariresult.com/${href}`);

          if (isDetailUrl(fullHref)) {
            // For dedicated category targets (Answer Key, Syllabus, Admission, Result, Admit Card), append category hash so each phase has its own verified record and doesn't collide with existing job post URLs
            const categorySuffix = target.defaultCategory
              ? target.defaultCategory.toLowerCase().replace(/[^a-z]/g, '')
              : '';
            const finalSourceUrl = (categorySuffix && categorySuffix !== 'latestjob')
              ? `${fullHref}#${categorySuffix}`
              : fullHref;

            const existingIndex = listLinks.findIndex(l => l.href === finalSourceUrl);
            if (existingIndex === -1) {
              listLinks.push({ text: rawText, href: finalSourceUrl, originalHref: fullHref, defaultCategory: target.defaultCategory });
              pageLinksCount++;
            } else if (target.defaultCategory && !listLinks[existingIndex].defaultCategory) {
              listLinks[existingIndex].defaultCategory = target.defaultCategory;
              listLinks[existingIndex].text = rawText;
            }
          }
        }
      });
    } catch (err) {
      console.error(`[LiveAlert Scraper] List fetch failed for ${targetUrl}:`, err.message);
    }
  }

  console.log(`[LiveAlert Scraper] Found ${listLinks.length} total unique listings across sources.`);

  // Caching optimization: fetch all existing sourceUrls from the database with details, category and status
  const existingAlerts = await LiveAlert.find({}, { sourceUrl: 1, title: 1, detailsText: 1, category: 1, status: 1 });
  const existingMap = new Map(existingAlerts.map(doc => [doc.sourceUrl, { 
    title: doc.title,
    hasDetails: !!doc.detailsText, 
    category: doc.category, 
    status: doc.status 
  }]));

  // Filter listLinks to only include those that either don't exist in DB, or exist but have no detailsText, or category/title changed, or need un-archiving
  const pendingListings = listLinks.filter(listing => {
    const existing = existingMap.get(listing.href);
    if (!existing) return true;
    if (!existing.hasDetails) return true;
    if (listing.defaultCategory && existing.category !== listing.defaultCategory) return true;
    if (existing.status !== 'active') return true;

    // Check if title or state changed (e.g. from Job to Admit Card / Answer Key / Result)
    const cleanListingText = (listing.text || '').replace(/\s+/g, ' ').trim().toLowerCase();
    const cleanExistingTitle = (existing.title || '').replace(/\s+/g, ' ').trim().toLowerCase();
    if (cleanListingText && cleanExistingTitle && cleanListingText !== cleanExistingTitle) {
      return true;
    }

    return false;
  });

  console.log(`[LiveAlert Scraper] ${pendingListings.length} of ${listLinks.length} listings are new or pending detail fetch.`);

  // Stratified selection to ensure Syllabus, Admit Card, Admission, Answer Key, Result, and Latest Jobs are all actively processed
  const categoryBuckets = {
    'Syllabus': [],
    'Admission': [],
    'Admit Card': [],
    'Answer Key': [],
    'Result': [],
    'Latest Job': [],
    'Other': []
  };

  // Freshness score helper to prioritize current month/year listings
  const getListingFreshnessScore = (item) => {
    const combined = `${item.href || ''} ${item.text || ''}`.toLowerCase();
    let score = 0;
    if (/sept|sep|09[-_]2026|september/i.test(combined)) score += 1000;
    else if (/aug|august|08[-_]2026/i.test(combined)) score += 600;
    else if (/jul|july|07[-_]2026/i.test(combined)) score += 400;
    else if (/jun|june|06[-_]2026/i.test(combined)) score += 300;
    else if (/2026/i.test(combined)) score += 200;
    else if (/2025/i.test(combined)) score += 50;
    return score;
  };

  for (const item of pendingListings) {
    const cat = item.defaultCategory || detectCategory(item.text, item.href);
    if (categoryBuckets[cat]) {
      categoryBuckets[cat].push(item);
    } else {
      categoryBuckets['Other'].push(item);
    }
  }

  // Sort each bucket by freshness score so September 2026 (आज & कल) notices are always processed first
  for (const cat of Object.keys(categoryBuckets)) {
    categoryBuckets[cat].sort((a, b) => getListingFreshnessScore(b) - getListingFreshnessScore(a));
  }

  const listingsToProcess = [];
  const priorityCategories = ['Syllabus', 'Admission', 'Admit Card', 'Answer Key', 'Result', 'Latest Job', 'Other'];

  // Take up to 7 items from each category per cycle (guarantees syllabus & admission get ingested immediately)
  for (let slot = 0; slot < 7; slot++) {
    for (const cat of priorityCategories) {
      if (categoryBuckets[cat].length > slot && listingsToProcess.length < 40) {
        listingsToProcess.push(categoryBuckets[cat][slot]);
      }
    }
  }

  // Fallback to fill up to 35 if some categories have fewer items
  if (listingsToProcess.length < 35) {
    for (const item of pendingListings) {
      if (!listingsToProcess.includes(item)) {
        listingsToProcess.push(item);
        if (listingsToProcess.length >= 35) break;
      }
    }
  }

  console.log(`[LiveAlert Scraper] Processing ${listingsToProcess.length} balanced pending listings across all categories (Syllabus: ${categoryBuckets['Syllabus'].length}, Admission: ${categoryBuckets['Admission'].length}, Admit Card: ${categoryBuckets['Admit Card'].length})...`);

  for (const listing of listingsToProcess) {
    try {
      const { text, href } = listing;

      // Handle direct PDF links
      if (href.toLowerCase().endsWith('.pdf')) {
        const dateInfo = extractDateFromSlugOrText(href, text, '');
        const board = extractBoardName(text);
        const safeGovtUrl = resolveOfficialGovtPortal(text, board, href);

        const cleanPdfTitle = sanitizeAndDeduplicateTitle(text, { maxLen: 85 }) || text;
        const pdfSlug = sanitizeJobSlug(cleanPdfTitle, board);
        await LiveAlert.updateOne(
          { sourceUrl: href },
          {
            $set: {
              title: cleanPdfTitle,
              boardName: board,
              lastDate: 'Check PDF Notice',
              postDate: dateInfo.postDate,
              parsedPostDate: dateInfo.parsedDate,
              officialUrl: safeGovtUrl,
              officialPdfUrl: safeGovtUrl,
              officialApplyUrl: safeGovtUrl,
              source: 'Official Portal',
              state: detectState(text, href),
              category: detectCategory(text, href),
              detailsText: 'Direct PDF notification link',
              isGlobal: false,
              isIndexable: true,
              indexingPriority: calculateIndexingPriority(cleanPdfTitle, board, 'PDF Notice')
            },
            $setOnInsert: {
              status: 'active',
              ...(pdfSlug ? { slug: pdfSlug } : {})
            }
          },
          { upsert: true }
        );
        console.log(`[LiveAlert Scraper] Saved direct PDF alert: "${text}"`);
        totalSaved++;
        continue;
      }

      // Fast non-blocking delay (300-600ms delay)
      const delay = 300 + Math.floor(Math.random() * 300);
      await sleep(delay);

      const fetchHref = listing.originalHref || href.split('#')[0];
      console.log(`[LiveAlert Scraper] Fetching details for: ${fetchHref}`);
      const details = await scrapeDetailedUrls(fetchHref);

      const { title, lastDate } = parseLinkText(text);
      const boardName = extractBoardName(title);
      const state = detectState(title, href);

      const effectiveCategory = listing.defaultCategory || detectCategory(title, href);
      const dateInfo = extractDateFromSlugOrText(href, title, details.detailsText, effectiveCategory);
      const parsedDate = dateInfo.parsedDate || parseFlexibleDate(details.postDate) || new Date();
      const finalPostDate = dateInfo.postDate || details.postDate || new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });

      // Fallback detailsText generator if scraping yields short text so NO job alert is ever skipped
      let finalDetailsText = details.detailsText ? details.detailsText.trim() : '';
      const safeGovtFallback = resolveOfficialGovtPortal(title, boardName, href);

      if (finalDetailsText.length < 50) {
        console.log(`[LiveAlert Scraper] Applying fallback detailsText for alert: "${title}"`);
        finalDetailsText = `Official Notification Alert: ${title}\nBoard/Organisation: ${boardName}\nState: ${state}\nCategory: ${listing.defaultCategory || detectCategory(title, href)}\nOfficial Portal: ${safeGovtFallback}\n\nKey Highlights:\n- Official recruitment announcement for ${title}.\n- Online application form and official notification links are active.\n- Interested candidates should check eligibility details and apply via the official link below.`;
      }

      // CRITICAL: Preserve exact scraped direct official links (SSO/IBPS/RRB/PDFs), and only use portal map if empty or competitor URL
      const isCleanDirectUrl = (u) => {
        if (!u || typeof u !== 'string' || !u.startsWith('http')) return false;
        return !isDisallowedThirdPartyDomain(u) && !u.includes('digitalhomeblog.in');
      };

      const finalLastDate = details.lastDate || lastDate || 'Check Official Notice';
      const finalOfficialApplyUrl = isCleanDirectUrl(details.officialApplyUrl)
        ? details.officialApplyUrl
        : resolveOfficialGovtPortal(title, boardName, safeGovtFallback);

      const finalOfficialPdfUrl = isCleanDirectUrl(details.officialPdfUrl)
        ? details.officialPdfUrl
        : resolveOfficialGovtPortal(title, boardName, safeGovtFallback);

      const finalOfficialUrl = isCleanDirectUrl(details.officialUrl)
        ? details.officialUrl
        : resolveOfficialGovtPortal(title, boardName, safeGovtFallback);

      // Final text sanitization — strip any remaining competitor mentions and deduplicate title
      const cleanTitle = sanitizeAndDeduplicateTitle(stripSarkariResultMentionsAndLinks(title), { maxLen: 85 });
      finalDetailsText = stripSarkariResultMentionsAndLinks(finalDetailsText);

      const detectedCat = detectCategory(title, href);
      const finalCategory = listing.defaultCategory || detectedCat;
      const safeParsedDate = (parsedDate && !isNaN(new Date(parsedDate).getTime())) ? parsedDate : new Date();
      const sevenDaysAgo = new Date();
      sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);

      const isNonApp = finalCategory === 'Result' || 
                       finalCategory === 'Admit Card' || 
                       finalCategory === 'Answer Key' || 
                       finalCategory === 'Syllabus' || 
                       finalCategory === 'Admission' ||
                       finalCategory === 'Certificate Verification' ||
                       /\b(admit card|result|answer key|syllabus|counselling|counseling|merit list|score card|exam date|city intimation|cut ?off|allotment)\b/i.test(title);

      // Strict 1-Week Gate for NEW vacancies: if an existing alert is already in DB, mark 'expired' (200 OK Graceful Expiry) rather than 'archived' (410)
      if (!isNonApp && safeParsedDate && safeParsedDate < sevenDaysAgo) {
        await LiveAlert.updateOne(
          { sourceUrl: href },
          { $set: { title: cleanTitle, status: 'expired', detailsText: finalDetailsText || 'Application Closed', parsedPostDate: safeParsedDate, category: finalCategory, state } }
        );
        continue;
      }

      const isExpired = isOldOrExpiredAlert(title, safeParsedDate, finalLastDate, finalCategory);
      if (isExpired) {
        await LiveAlert.updateOne(
          { sourceUrl: href },
          { $set: { title: cleanTitle, status: 'expired', detailsText: finalDetailsText || 'Application Closed', parsedPostDate: safeParsedDate, category: finalCategory, state } }
        );
        continue; // Skip expired notices
      }
      const computedStatus = 'active';

      // Save or update to DB (ONLY assign slug on insert so existing URLs NEVER change)
      const generatedInsertSlug = sanitizeJobSlug(cleanTitle, boardName);
      const computedPriority = calculateIndexingPriority(cleanTitle, boardName, finalCategory);
      const upsertRes = await LiveAlert.updateOne(
        { sourceUrl: href },
        {
          $set: {
            title: cleanTitle,
            boardName,
            lastDate: finalLastDate,
            postDate: finalPostDate,
            parsedPostDate: safeParsedDate,
            officialUrl: finalOfficialUrl,
            officialPdfUrl: finalOfficialPdfUrl,
            officialApplyUrl: finalOfficialApplyUrl,
            source: 'Official Portal',
            state,
            category: finalCategory,
            detailsText: finalDetailsText,
            isGlobal: false,
            isIndexable: true,
            indexingPriority: computedPriority,
            status: computedStatus
          },
          ...(generatedInsertSlug ? { $setOnInsert: { slug: generatedInsertSlug } } : {})
        },
        { upsert: true }
      );
      
      console.log(`[LiveAlert Scraper] Saved alert: "${cleanTitle}" [State: ${state}]`);
      totalSaved++;

      if (computedStatus === 'active' && upsertRes.upsertedCount > 0 && computedPriority === 'URGENT' && generatedInsertSlug) {
        try {
          const { sendPushNotification } = require('../../shared/services/pushNotificationService');
          sendPushNotification({
            _id: upsertRes.upsertedId,
            title: cleanTitle,
            slug: generatedInsertSlug,
            boardName,
            category: finalCategory,
            urlType: 'alert',
            excerpt: `${boardName} (${state}): ${finalCategory} जारी। डायरेक्ट लिंक व नोटिफिकेशन के लिए क्लिक करें।`
          }, { isAuto: true }).catch(() => {});
        } catch (pushErr) {}
      }

      if (computedStatus === 'active') {
        try {
          const { generateWebStoryForLiveAlert } = require('../posts/webstory.service');
          LiveAlert.findOne({ sourceUrl: href }).then(doc => {
            if (doc && (doc.indexingPriority === 'URGENT' || doc.category === 'Current Affairs')) {
              generateWebStoryForLiveAlert(doc).catch(() => {});
            }
          }).catch(() => {});
        } catch (wsErr) {}
      }
    } catch (err) {
      console.error(`[LiveAlert Scraper] Failed to process listing:`, listing.href, err.message);
    }
  }

  // Multi-State Government Job Feeds Ingestion
  try {
    const stateSaved = await scrapeStateHubFeeds();
    totalSaved += (stateSaved || 0);
  } catch (stateScrapeErr) {
    console.error('[Multi-State Scraper] Feed processing notice:', stateScrapeErr.message);
  }

  // Dedicated Offline Vacancies Feed Ingestion
  try {
    const offlineSaved = await scrapeOfflineVacancies();
    totalSaved += (offlineSaved || 0);
  } catch (offlineScrapeErr) {
    console.error('[Offline Form Scraper] Feed processing notice:', offlineScrapeErr.message);
  }

  console.log(`[LiveAlert Scraper] Completed! Saved/updated ${totalSaved} total raw alerts across Central & All States.`);

  // Autopilot Trigger: Find all active alerts and automatically draft blog posts for them in the background
  try {
    const Settings = require('../settings/settings.model');
    const disableSetting = await Settings.findOne({ key: 'disableAutopilot' });
    const isAutopilotDisabled = disableSetting ? disableSetting.value === true : process.env.DISABLE_AUTOPILOT === 'true';

    if (isAutopilotDisabled) {
      console.log('[Autopilot] Automatic drafting is disabled via settings toggle.');
      return totalSaved;
    }
  } catch (dbErr) {
    console.error('[Autopilot] Settings database check failed:', dbErr.message);
  }

  try {
    let autopilotRateLimitCooldownUntil = global.__autopilotCooldownUntil || 0;
    if (Date.now() < autopilotRateLimitCooldownUntil) {
      const remainingMins = Math.round((autopilotRateLimitCooldownUntil - Date.now()) / 60000);
      console.log(`[Autopilot] AI Rate-limit cooldown active (${remainingMins}m remaining). Skipping to protect server performance.`);
      return totalSaved;
    }

    // High-Traffic Search Volume & Demand Priority Scoring
    function calculateSearchTrafficScore(alertDoc) {
      const text = `${alertDoc.title || ''} ${alertDoc.boardName || ''} ${alertDoc.category || ''}`.toLowerCase();
      let score = 0;

      // Tier 1: Mega High-Search Central & National Vacancies (+50 pts)
      if (/\b(ssc|cgl|chsl|mts|cpo|gd constable|upsc|ias|ips|nda|cds|rrb|railway|rrc|alp|technician|ntpc|group d)\b/i.test(text)) score += 50;
      if (/\b(police|constable|sub inspector|daroga|si recruitment|home guard|jail warder)\b/i.test(text)) score += 45;
      if (/\b(ibps|sbi|bank of baroda|pnb|rbi|bank po|bank clerk|bank so)\b/i.test(text)) score += 40;
      if (/\b(army|navy|air force|agniveer|bsf|crpf|cisf|itbp|ssb|coast guard)\b/i.test(text)) score += 40;
      if (/\b(upsssc|uppsc|bpsc|bssc|mppsc|mpesb|rpsc|rsmssb|dsssb|mpsc|kpsc|tnpsc|tspsc|appsc|hssc|hpsc)\b/i.test(text)) score += 35;
      if (/\b(teacher|tet|ctet|reet|tgt|pgt|prt|bed|deled|assistant teacher|shikshak)\b/i.test(text)) score += 35;
      if (/\b(yojna|yojana|kaushal|kushal|vikas mission|rojgar|outsourcing|anganwadi|samagra shiksha|gram panchayat|dairy development|block program|prabandhak)\b/i.test(text)) score += 40;
      if (/\b(high court|supreme court|district court|patwari|lekhpal|amin|vdo|gram sachiv)\b/i.test(text)) score += 30;
      if (/\b(isro|drdo|barc|iocl|ongc|sail|bhel|ntpc|powergrid|coal india)\b/i.test(text)) score += 30;
      if (/\b(staff nurse|anm|gnm|pharmacist|cho|medical officer|lab technician)\b/i.test(text)) score += 25;
      if (/\b(junior engineer|je |assistant engineer|ae |supervisor)\b/i.test(text)) score += 25;

      // Low-Demand / Niche Internal College Volunteer Penalties (-40 pts to skip drafting)
      if (/\b(visiting faculty|guest faculty|guest lecturer|para legal|adhikar saathi|part time|temporary teaching assistant)\b/i.test(text)) score -= 40;
      if (/\b(project jrf|project assistant|project fellow|research fellow|jrf|srf)\b/i.test(text)) score -= 25;

      return score;
    }

    // Strict Daily Post Cap for Sarkari Jobs: Exactly 4 heavy-traffic posts per day to dominate search rankings safely
    const BlogPost = require('../posts/post.model');
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);
    const todaySarkariCount = await BlogPost.countDocuments({
      createdAt: { $gte: startOfToday },
      category: 'Sarkari Jobs & Exams',
      status: 'published'
    });

    const MAX_DAILY_SARKARI_POSTS = 4;
    const threeDaysAgo = new Date();
    threeDaysAgo.setDate(threeDaysAgo.getDate() - 3);

    // Auto-Highlight Handler: When daily blog limit (4 posts) is reached or staggering,
    // prominently highlight all other high-traffic vacancies on Homepage & Live Alerts feed!
    const candidateAlerts = await LiveAlert.find({ 
      status: 'active',
      createdAt: { $gte: threeDaysAgo }
    }).limit(60);

    const highTrafficAlerts = candidateAlerts
      .map(alert => ({ alert, score: calculateSearchTrafficScore(alert) }))
      .filter(item => item.score >= 30);

    const unhighlighted = highTrafficAlerts
      .filter(item => !item.alert.isHighlight)
      .map(item => item.alert._id);

    if (unhighlighted.length > 0) {
      await LiveAlert.updateMany({ _id: { $in: unhighlighted } }, { $set: { isHighlight: true } });
      console.log(`[Autopilot Highlights] Daily blog limit active: Highlighted ${unhighlighted.length} hot vacancies on Homepage & Live Alerts feed.`);
    }

    if (todaySarkariCount >= MAX_DAILY_SARKARI_POSTS) {
      console.log(`[Autopilot] Daily Sarkari Jobs quota reached (${todaySarkariCount}/${MAX_DAILY_SARKARI_POSTS} posts published today). Rest of the top vacancies are highlighted for users!`);
      return totalSaved;
    }

    // Natural Stagger Cooldown: At least 2.5 hours (150 minutes) gap between Sarkari job posts for organic crawling
    const lastSarkariPost = await BlogPost.findOne({ category: 'Sarkari Jobs & Exams', status: 'published' }).sort({ createdAt: -1 });
    if (lastSarkariPost && (Date.now() - new Date(lastSarkariPost.createdAt).getTime()) < 2.5 * 60 * 60 * 1000) {
      const minutesAgo = Math.round((Date.now() - new Date(lastSarkariPost.createdAt).getTime()) / 60000);
      console.log(`[Autopilot] Sarkari Jobs stagger active (Last post ${minutesAgo}m ago, minimum gap 150m). Remaining vacancies highlighted on live feed.`);
      return totalSaved;
    }

    console.log(`[Autopilot] Scanning for unattempted high-priority alerts for auto-drafting...`);
    const unattemptedAlerts = await LiveAlert.find({ 
      status: 'active',
      createdAt: { $gte: threeDaysAgo },
      autopilotAttemptedAt: { $exists: false }
    }).limit(30);

    // Filter and sort candidates by Search Traffic Priority Score
    // STRICT RULE: Only select High Demand & Heavy Traffic vacancies (score >= 35: SSC, RRB, Police, UPSC, Bank, Selection Boards)
    const activeAlerts = unattemptedAlerts
      .map(alert => ({ alert, score: calculateSearchTrafficScore(alert) }))
      .filter(item => item.score >= 35) // Only high-demand, heavy-traffic vacancies
      .sort((a, b) => b.score - a.score) // Highest search demand first
      .slice(0, 1) // Strictly 1 single post per cycle (never dump multiple at once)
      .map(item => item.alert);

    if (activeAlerts.length > 0) {
      console.log(`[Autopilot] Selected ${activeAlerts.length} high-traffic prioritized vacancies for auto-drafting...`);
      const Settings = require('../settings/settings.model');
      const { draftAlertToPostDoc } = require('./liveAlert.controller');
      for (const alert of activeAlerts) {
        try {
          const disableSetting = await Settings.findOne({ key: 'disableAutopilot' });
          const isAutopilotDisabled = disableSetting ? disableSetting.value === true : process.env.DISABLE_AUTOPILOT === 'true';
          if (isAutopilotDisabled) {
            console.log('[Autopilot] Mid-run cancellation detected: Autopilot was turned OFF. Aborting remaining batch.');
            break;
          }
        } catch (checkErr) {
          console.warn('[Autopilot] Failed to check status mid-run:', checkErr.message);
        }

        // Mark as attempted so we don't repeatedly bombard failing alerts every 15m
        try {
          await LiveAlert.updateOne({ _id: alert._id }, { $set: { autopilotAttemptedAt: new Date() } });
        } catch (mErr) {}

        try {
          console.log(`[Autopilot] Automatically drafting post for alert: "${alert.title}"`);
          await draftAlertToPostDoc(alert);
          
          // Introduce a 20-second delay between alerts to respect API rate limits
          console.log(`[Autopilot] Waiting 20 seconds before next auto-draft to respect API rate limits...`);
          await new Promise(resolve => setTimeout(resolve, 20000));
        } catch (draftErr) {
          console.error(`[Autopilot] Failed to auto-draft alert "${alert.title}":`, draftErr.message);
          
          if (draftErr.message && (draftErr.message.includes('429') || draftErr.message.includes('Rate limit'))) {
            global.__autopilotCooldownUntil = Date.now() + 60 * 60 * 1000; // 1-hour cooldown
            console.warn(`[Autopilot] Rate limit (429) detected! Cooldown set for 1 hour to protect server performance.`);
            break; // Abort this scraper run's loop
          }
          
          // 10 second cooldown on other failures
          await new Promise(resolve => setTimeout(resolve, 10000));
        }
      }
    }
  } catch (autoErr) {
    console.error(`[Autopilot] Main auto-draft trigger failed:`, autoErr.message);
  }

  // Auto-Generate Deterministic High-CTR Web Stories for Tier-1 LiveAlert Jobs (Max 8/day)
  try {
    const { generateWebStoryForLiveAlert } = require('../posts/webstory.service');
    const urgentCandidateAlerts = await LiveAlert.find({
      status: 'active',
      isGlobal: { $ne: true },
      indexingPriority: 'URGENT',
      createdAt: { $gte: new Date(Date.now() - 48 * 60 * 60 * 1000) }
    }).sort({ createdAt: -1 }).limit(10);

    for (const uAlert of urgentCandidateAlerts) {
      await generateWebStoryForLiveAlert(uAlert);
    }
  } catch (wsErr) {
    console.warn('[LiveAlert Cron] Auto WebStory generation batch notice:', wsErr.message);
  }

  return totalSaved;
}

async function publishNextQueuedPost() {
  try {
    const Settings = require('../settings/settings.model');
    const disableSetting = await Settings.findOne({ key: 'disableQueuePublisher' });
    // Default to false (ENABLED) so scheduled posts automatically publish and share to Telegram
    const isPublisherDisabled = disableSetting ? disableSetting.value === true : false;

    if (isPublisherDisabled) {
      console.log('[Queue Publisher] Auto-publishing skipped: Queue Publisher is disabled in settings.');
      return;
    }

    const BlogPost = require('../posts/post.model');
    // Find the oldest draft post (FIFO queue)
    const oldestDraft = await BlogPost.findOne({ status: 'draft' }).sort({ createdAt: 1 });
    if (!oldestDraft) {
      console.log('[Queue Publisher] No draft posts in queue to publish.');
      return;
    }

    console.log(`[Queue Publisher] Automatically publishing oldest queued draft: "${oldestDraft.title}"`);
    oldestDraft.status = 'published';
    oldestDraft.publishedAt = new Date();
    await oldestDraft.save(); // Automatically triggers Google Indexing & Two-Way linking hooks!

    // Auto share to Telegram & WhatsApp Channel
    try {
      const { sendTelegramMessage } = require('../../shared/services/telegramService');
      await sendTelegramMessage(oldestDraft);
      console.log(`[Queue Publisher] Successfully shared auto-published post to Telegram: "${oldestDraft.title}"`);
    } catch (tgErr) {
      console.error('[Queue Publisher] Failed to send Telegram message for auto-published post:', tgErr.message);
    }

    try {
      const { sendWhatsappChannelMessage } = require('../../shared/services/whatsappService');
      await sendWhatsappChannelMessage(oldestDraft);
      console.log(`[Queue Publisher] Successfully shared auto-published post to WhatsApp: "${oldestDraft.title}"`);
    } catch (waErr) {
      console.error('[Queue Publisher] Failed to send WhatsApp message for auto-published post:', waErr.message);
    }
  } catch (err) {
    console.error('[Queue Publisher] Error during scheduled auto-publish:', err.message);
  }
}
function initScheduler() {
  const cron = require('node-cron');
  const { logAutomation } = require('../../shared/utils/automationLogger');
  const { runCompetitorPurge } = require('../../shared/utils/purgeCompetitorLinksDaemon');
  
  // 1. Competitor Link Purge & Official Link Resolver: Runs every 2 hours (saves CPU & database resources)
  cron.schedule('0 */2 * * *', async () => {
    try {
      await runCompetitorPurge();
    } catch (err) {
      console.error('[LiveAlert Scheduler] 2h Competitor Purge error:', err.message);
    }
  });

  // Helper to sweep all live alerts whose deadline has passed or belong to past years
  async function sweepExpiredLiveAlerts() {
    try {
      const now = new Date();
      const activeAlerts = await LiveAlert.find({ status: { $in: ['active', 'published'] } });
      let expiredCount = 0;
      for (const a of activeAlerts) {
        let isExpired = false;
        const titleLower = (a.title || '').toLowerCase();
        const isNonApp = a.category === 'Result' || a.category === 'Admit Card' || a.category === 'Answer Key' || a.category === 'Syllabus' || a.category === 'Admission' || /\b(admit card|result|answer key|syllabus|counselling|counseling|merit list|score card|exam date|city intimation)\b/i.test(titleLower);

        if (!isNonApp && a.lastDate) {
          const deadline = parseIndianDate(a.lastDate);
          if (deadline && deadline < now) {
            isExpired = true;
          }
        }
        if (!isExpired && isOldOrExpiredAlert(a.title, a.parsedPostDate, a.lastDate, a.category)) {
          isExpired = true;
        }
        if (isExpired) {
          await LiveAlert.updateOne({ _id: a._id }, { $set: { status: 'expired' } });
          expiredCount++;
        }
      }
      if (expiredCount > 0) {
        console.log(`[Auto Expiry Sweep] Automatically transitioned ${expiredCount} expired alerts to 'expired' status.`);
      }
    } catch (err) {
      console.error('[Auto Expiry Sweep] Error:', err.message);
    }
  }

  // Scraper Run: Every 15 minutes
  cron.schedule('*/15 * * * *', async () => {
    try {
      await sweepExpiredLiveAlerts();
      logAutomation({ service: 'SCRAPER', level: 'INFO', action: '15m Scraper Start', message: 'Cron job initiated multi-source DOM scrape' });
      const totalSaved = await scrapeFeeds();
      await sweepExpiredLiveAlerts();
      logAutomation({ service: 'SCRAPER', level: 'SUCCESS', action: '15m Scraper Finish', message: `Scraper completed successfully. Processed/Saved ${totalSaved || 0} updates.`, metadata: { totalSaved } });
    } catch (err) {
      console.error('[LiveAlert Scheduler] Cron task error:', err.message);
      logAutomation({ service: 'SCRAPER', level: 'ERROR', action: '15m Scraper Failed', message: err.message });
    }
  });

  // Queue Publisher: Daily at 9:00 AM and 6:00 PM (IST / Server Time)
  cron.schedule('0 9,18 * * *', async () => {
    try {
      const Settings = require('../settings/settings.model');
      const disableSetting = await Settings.findOne({ key: 'disableQueuePublisher' });
      const isPublisherDisabled = disableSetting ? disableSetting.value === true : true;

      if (isPublisherDisabled) {
        console.log('[LiveAlert Scheduler] Queue publisher skipped: Queue Publisher is disabled in settings.');
        return;
      }

      console.log('[LiveAlert Scheduler] Executing scheduled peak-hour queue publisher...');
      logAutomation({ service: 'SYSTEM_CRON', level: 'INFO', action: 'Peak-Hour Queue Publisher', message: 'Executing scheduled peak-hour queue publisher for Telegram/WhatsApp' });
      await publishNextQueuedPost();
    } catch (err) {
      console.error('[LiveAlert Scheduler] Queue publisher error:', err.message);
      logAutomation({ service: 'SYSTEM_CRON', level: 'ERROR', action: 'Queue Publisher Failed', message: err.message });
    }
  });

  // Expiry Daemon: Daily at midnight (00:00 AM Server Time)
  cron.schedule('0 0 * * *', async () => {
    try {
      const Settings = require('../settings/settings.model');
      const expirySetting = await Settings.findOne({ key: 'disableExpiryDaemon' });
      const isExpiryDisabled = expirySetting ? expirySetting.value === true : false;
      
      if (isExpiryDisabled) {
        console.log('[LiveAlert Scheduler] Daily post expiry check skipped: Expiry Daemon is disabled in settings.');
        return;
      }

      console.log('[LiveAlert Scheduler] Running daily post expiry check...');
      logAutomation({ service: 'SYSTEM_CRON', level: 'INFO', action: 'Midnight Expiry Daemon', message: 'Running daily job alert expiry check' });
      const { checkAndFlagExpiredPosts } = require('../../shared/utils/expiryDaemon');
      await checkAndFlagExpiredPosts();
    } catch (err) {
      console.error('[LiveAlert Scheduler] Expiry Daemon error:', err.message);
      logAutomation({ service: 'SYSTEM_CRON', level: 'ERROR', action: 'Expiry Daemon Failed', message: err.message });
    }
  });

  // Auto GSC Traffic Booster Daemon: Runs every 6 hours
  cron.schedule('0 */6 * * *', async () => {
    try {
      console.log('[LiveAlert Scheduler] Running Auto GSC Traffic Booster Daemon...');
      const { runAutoGscBoost } = require('../../shared/utils/gscAutoBooster');
      await runAutoGscBoost();
    } catch (err) {
      console.error('[LiveAlert Scheduler] Auto GSC Booster Daemon error:', err.message);
    }
  });

  // Bulk Indexing Sweeper: Runs every 12 hours to continuously flush unindexed backlog into Google & Bing
  cron.schedule('0 */12 * * *', async () => {
    try {
      console.log('[LiveAlert Scheduler] Running 12-hour Bulk Indexing Sweeper...');
      const { runBulkIndexSweep } = require('../../shared/utils/bulkIndexBooster');
      await runBulkIndexSweep();
    } catch (err) {
      console.error('[LiveAlert Scheduler] Bulk Index Sweeper error:', err.message);
    }
  });

  // PageSpeed 2x Daily Performance Monitor (8:00 AM & 8:00 PM IST)
  try {
    const { initPageSpeedMonitorCron } = require('../../shared/services/pageSpeedMonitorCron');
    initPageSpeedMonitorCron();
  } catch (psErr) {
    console.error('[LiveAlert Scheduler] PageSpeed Monitor Cron init failed:', psErr.message);
  }

  console.log('[LiveAlert Scheduler] Node-cron initialized: Scraper (15m), Queue (9AM, 6PM), PageSpeed Monitor (8AM, 8PM), Auto-GSC Boost (6h) & Expiry (00:00).');
  logAutomation({ service: 'SYSTEM_CRON', level: 'SUCCESS', action: 'Scheduler Initialized', message: 'Node-cron active for Scraper (15m), Queue (9AM, 6PM), PageSpeed Monitor (8AM, 8PM), Auto-GSC Boost (6h) & Expiry (00:00)' });

  // Run initial startup tasks immediately (asynchronously in the background)
  Promise.resolve().then(async () => {
    const { logAutomation } = require('../../shared/utils/automationLogger');
    console.log('[LiveAlert Scheduler] Running initial startup scrape...');
    logAutomation({ service: 'SCRAPER', level: 'INFO', action: 'Startup Scraper Start', message: 'Triggered initial background DOM scrape for job alert feeds' });
    try {
      const totalSaved = await scrapeFeeds();
      console.log('[LiveAlert Scheduler] Initial startup scrape completed successfully.');
      logAutomation({ service: 'SCRAPER', level: 'SUCCESS', action: 'Startup Scraper Finish', message: `Initial background DOM scrape finished. ${totalSaved || 0} alerts processed/saved.`, metadata: { totalSaved } });
    } catch (err) {
      console.error('[LiveAlert Scheduler] Initial startup scrape failed:', err.message);
      logAutomation({ service: 'SCRAPER', level: 'ERROR', action: 'Startup Scraper Failed', message: err.message });
    }

    console.log('[LiveAlert Scheduler] Running initial startup post expiry check...');
    try {
      const Settings = require('../settings/settings.model');
      const expirySetting = await Settings.findOne({ key: 'disableExpiryDaemon' });
      const isExpiryDisabled = expirySetting ? expirySetting.value === true : false;
      
      if (isExpiryDisabled) {
        console.log('[LiveAlert Scheduler] Startup post expiry check skipped: Expiry Daemon is disabled in settings.');
      } else {
        const { checkAndFlagExpiredPosts } = require('../../shared/utils/expiryDaemon');
        await checkAndFlagExpiredPosts();
        console.log('[LiveAlert Scheduler] Initial startup post expiry check completed.');
        logAutomation({ service: 'SYSTEM_CRON', level: 'SUCCESS', action: 'Startup Expiry Check', message: 'Initial startup job alert expiry check completed' });
      }
    } catch (err) {
      console.error('[LiveAlert Scheduler] Initial startup post expiry check failed:', err.message);
      logAutomation({ service: 'SYSTEM_CRON', level: 'ERROR', action: 'Startup Expiry Check Failed', message: err.message });
    }

    try {
      require('../posts/webstory.model');
      const WebStory = mongoose.model('WebStory');
      const count = await WebStory.countDocuments();
      logAutomation({ service: 'WEB_STORY', level: 'SUCCESS', action: 'Web Stories System Sync', message: `Web Story Engine active with ${count} total visual Google Discover Web Stories ready`, metadata: { totalStories: count } });
    } catch (wsErr) {}

    // Initial Startup Competitor Link Purge
    try {
      console.log('[LiveAlert Scheduler] Running initial startup Competitor Link Purge...');
      await runCompetitorPurge();
    } catch (purgeErr) {
      console.error('[LiveAlert Scheduler] Startup Competitor Link Purge error:', purgeErr.message);
    }
  });
}

module.exports = { scrapeFeeds, initScheduler, publishNextQueuedPost, scrapeDetailedUrls, scrapeOfflineVacancies };
