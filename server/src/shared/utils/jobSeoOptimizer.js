/**
 * Job SEO & Keyword Targeting Optimization Engine
 *digitalhomeblog.in
 *
 * Implements high-intent long-tail keywords, deterministic high-CTR titles,
 * 140-155 char transactional meta descriptions, clean URL slug sanitization,
 * and valid FAQPage + JobPosting JSON-LD schemas.
 */

const { sanitizeAndDeduplicateTitle } = require('./titleSanitizer');

function sanitizeJobSlug(title = '', boardName = '', fallbackId = '') {
  let text = `${title}`.toLowerCase();

  // Strip file extensions, brackets, and quotes
  text = text.replace(/\.pdf|\.doc|\.html?/gi, '');
  text = text.replace(/[\(\)\[\]\{\}\<\>]/g, ' ');

  // Remove noise filler words to make slugs punchy & search-focused
  const noiseWords = [
    /\bonline form\b/gi,
    /\bapply online\b/gi,
    /\bclick here\b/gi,
    /\bvarious post\b/gi,
    /\bvarious posts\b/gi,
    /\bdirect link\b/gi,
    /\bofficial portal\b/gi,
    /\bnotification\b/gi,
    /\bdownload\b/gi,
    /\bcheck\b/gi,
    /\bhere\b/gi,
    /\bdetails\b/gi,
    /\blatest\b/gi,
    /\bupdate\b/gi,
    /\bupdated\b/gi,
    /\bnew\b/gi
  ];
  for (const nw of noiseWords) {
    text = text.replace(nw, ' ');
  }

  // Replace special characters with hyphens
  text = text.replace(/[^a-z0-9]+/g, '-');
  // Collapse consecutive hyphens
  text = text.replace(/-+/g, '-');
  // Trim leading/trailing hyphens
  text = text.replace(/^-+|-+$/g, '');

  // Extract year or default to 2026
  const hasYear = /(?:202[4-9]|2030)/.test(text);
  if (!hasYear) {
    text = `${text}-2026`;
  }

  // Ensure 'recruitment' or 'admission' or 'exam' is present for high-intent SEO
  if (!text.includes('recruitment') && !text.includes('admission') && !text.includes('exam') && !text.includes('bharti') && !text.includes('admit-card') && !text.includes('result')) {
    text = text.replace(/-(202[4-9]|2030)$/, '-recruitment-$1');
  }

  // Limit slug length safely
  if (text.length > 80) {
    const parts = text.split('-');
    let truncated = '';
    for (const part of parts) {
      if ((truncated + '-' + part).length > 70) break;
      truncated = truncated ? `${truncated}-${part}` : part;
    }
    const yearMatch = text.match(/(202[4-9]|2030)$/);
    if (yearMatch && !truncated.endsWith(yearMatch[1])) {
      truncated = `${truncated}-${yearMatch[1]}`;
    }
    text = truncated || text.slice(0, 75).replace(/-+$/, '');
  }

  return text || (fallbackId ? `job-${fallbackId}` : 'sarkari-recruitment-2026');
}

/**
 * Extracts structured metadata (Job Name, Year, Vacancy Count, Qualification, Board) from raw alert
 */
function parseJobMetadata(alert = {}) {
  const rawTitle = (alert.title || '').trim();
  const rawBoard = (alert.boardName || '').trim();
  const details = (alert.detailsText || '').trim();

  // 1. Detect Year
  const yearMatch = rawTitle.match(/\b(202[5-9]|2030)\b/) || details.match(/\b(202[5-9]|2030)\b/);
  const year = yearMatch ? yearMatch[1] : '2026';

  // 2. Extract Vacancy Count
  let vacancyCount = '';
  const postPatterns = [
    /Total\s*(?:Post|Vacancy|Vacancies|Pad)\s*[:=\-]?\s*(\d{1,6})/i,
    /(\d{1,6})\s*(?:Post|Posts|Vacancy|Vacancies|पदों|पद)\b/i,
    /\s[-–]\s*(\d{1,5})\s+[A-Z]/,
    /\b(\d{1,6})\s*Total Vacanc/i
  ];
  for (const pat of postPatterns) {
    const m = rawTitle.match(pat) || details.match(pat);
    if (m && m[1] && parseInt(m[1], 10) > 0) {
      vacancyCount = m[1];
      break;
    }
  }

  // 3. Clean Job Name / Department
  let jobName = rawTitle;
  // Strip trailing site names
  jobName = jobName.replace(/\s*\|\s*(?:Digital Home|Sarkari Result|Official).*$/i, '');
  // Strip redundant phrases at the end like "Online Form 2026", "Online Form", "Apply Online"
  jobName = jobName.replace(/\s*(?:Online Form|Apply Online|Recruitment|Notification)\s*(?:202[4-9]|2030)?\s*$/i, '');
  // Clean extra spaces and deduplicate words
  jobName = sanitizeAndDeduplicateTitle(jobName);
  if (!jobName) {
    jobName = rawBoard || 'Government Department';
  }

  // 4. Board Name
  const board = rawBoard && rawBoard !== 'Official Board' ? rawBoard : (alert.state ? `${alert.state} Govt / Commission` : 'Government of India');

  // 5. Qualification Summary
  let qualification = '10th / 12th / ITI / Diploma / Graduate Degree';
  if (/Graduate|Bachelor|Degree|B\.?E|B\.?Tech/i.test(details) || /Graduate|Degree/i.test(rawTitle)) {
    qualification = 'Bachelor Degree / Graduation in Relevant Discipline';
  } else if (/12th|Intermediate|10\+2/i.test(details) || /12th|10\+2/i.test(rawTitle)) {
    qualification = '12th Pass (10+2 Intermediate)';
  } else if (/10th|Matric|High School/i.test(details) || /10th|Matric/i.test(rawTitle)) {
    qualification = '10th Pass (High School Matriculation)';
  } else if (/ITI/i.test(details) || /ITI/i.test(rawTitle)) {
    qualification = '10th Pass with ITI Certificate';
  } else if (/Post Graduate|Master|PG/i.test(details) || /PG|Master/i.test(rawTitle)) {
    qualification = 'Master Degree / Post Graduation';
  }

  return {
    jobName,
    year,
    vacancyCount,
    board,
    qualification,
    state: alert.state || 'All India',
    category: alert.category || 'Latest Job',
    lastDate: alert.lastDate && alert.lastDate !== 'N/A' ? alert.lastDate : 'As per Official Schedule',
    postDate: alert.postDate || '2026',
    applyUrl: alert.officialApplyUrl || alert.officialUrl || alert.sourceUrl || 'https://www.digitalhomeblog.in',
    pdfUrl: alert.officialPdfUrl || alert.sourceUrl || 'https://www.digitalhomeblog.in'
  };
}

const STATE_SHORT_MAP = {
  'uttar pradesh': 'UP',
  'madhya pradesh': 'MP',
  'himachal pradesh': 'HP',
  'andhra pradesh': 'AP',
  'west bengal': 'WB',
  'bihar': 'Bihar',
  'rajasthan': 'Rajasthan',
  'jharkhand': 'Jharkhand',
  'odisha': 'Odisha',
  'haryana': 'Haryana',
  'delhi': 'Delhi',
  'maharashtra': 'Maharashtra',
  'chhattisgarh': 'CG',
  'uttarakhand': 'Uttarakhand',
  'punjab': 'Punjab',
  'gujarat': 'Gujarat'
};

/**
 * Clean, Natural High-CTR Dynamic Title Template:
 * Front-loads the exact entity: [State] [Board] [Post Name] [Intent/Action]
 * Zero forced boilerplate ("Sarkari Job:") so Google mobile displays the exact exam/post name.
 * Example: `UPSSSC 1784 Junior Assistant Recruitment 2026 – Apply Online Form`
 * Example Result: `Indian Bank SO Result 2026 Out – Score Card & Cut Off Marks`
 */
function buildHighCtrJobTitle(meta) {
  const { jobName, year = '2026', board, state, vacancyCount, category } = meta;
  const stateStr = (state && state !== 'Central/All India' && state !== 'All India') ? `${state} ` : '';
  const organization = (board && board !== 'Official Board') ? board : (state ? `${state} Govt` : '');
  let postName = jobName || 'Various Vacancies';

  // Strip duplicate leading repetitive prefixes
  postName = postName.replace(/^(?:sarkari\s+(?:job|result)\s*:\s*)+/gi, '').trim();

  // Prevent duplicate state prefix if organization already starts with state
  let cleanOrg = organization;
  if (stateStr && cleanOrg.toLowerCase().startsWith(state.toLowerCase())) {
    cleanOrg = cleanOrg.slice(state.length).trim();
  }

  // Prevent duplicate organization if postName already contains organization
  let cleanPost = postName;
  if (cleanOrg && cleanPost.toLowerCase().includes(cleanOrg.toLowerCase())) {
    cleanOrg = '';
  }

  const orgPart = cleanOrg ? `${cleanOrg} ` : '';
  let postPart = cleanPost || 'Vacancies';

  // Determine intent trigger hook based on category and title content
  const combinedText = `${postPart} ${category || ''}`.toLowerCase();
  let actionHook = '– Apply Online Form';
  let isNonJob = false;

  if (combinedText.includes('result') || combinedText.includes('score card') || combinedText.includes('merit list')) {
    actionHook = '– Score Card & Cut Off Marks Out';
    isNonJob = true;
  } else if (combinedText.includes('admit') || combinedText.includes('hall ticket') || combinedText.includes('call letter')) {
    actionHook = '– Download Hall Ticket / Admit Card';
    isNonJob = true;
  } else if (combinedText.includes('answer key') || combinedText.includes('response sheet')) {
    actionHook = '– Check Response Sheet & Answer Key';
    isNonJob = true;
  } else if (combinedText.includes('admission') || combinedText.includes('entrance') || combinedText.includes('counselling')) {
    actionHook = '– Admission Form Online';
    isNonJob = true;
  } else if (combinedText.includes('syllabus') || combinedText.includes('exam pattern')) {
    actionHook = '– Exam Pattern & Syllabus PDF';
    isNonJob = true;
  } else if (vacancyCount && parseInt(vacancyCount, 10) > 0) {
    actionHook = `– Apply Online (${vacancyCount} Posts)`;
  }

  let rawTitle = `${stateStr}${orgPart}${postPart}`.trim();
  const hasActionNoun = /recruitment|bharti|vacancy|vacancies|exam|admit|result|syllabus|admission|answer key/i.test(rawTitle);
  const hasYear = /202[4-9]|2030/i.test(rawTitle);

  if (!hasActionNoun && !isNonJob) {
    rawTitle += hasYear ? ' Recruitment' : ` Recruitment ${year}`;
  } else if (!hasYear) {
    rawTitle += ` ${year}`;
  }

  // Append action hook if not already present in the title
  const hasExistingHook = /–|apply online|admit card|hall ticket|result|score card|admission|answer key|syllabus/i.test(rawTitle);
  if (!hasExistingHook) {
    rawTitle = `${rawTitle} ${actionHook}`;
  }

  return sanitizeAndDeduplicateTitle(rawTitle, { maxLen: 85 });
}

/**
 * Category-aware, human-written Meta Description (140-160 characters):
 * Perfectly matches search intent so CTR and Google search snippet ranking remain high.
 */
function buildHighCtrMetaDesc(meta) {
  const { jobName, year = '2026', board, state, vacancyCount, category } = meta;
  const stateStr = (state && state !== 'Central/All India' && state !== 'All India') ? `${state} ` : '';
  const organization = (board && board !== 'Official Board') ? board : (state ? `${state} Govt` : '');
  let postName = (jobName || 'Various Vacancies').replace(/^(?:sarkari\s+(?:job|result)\s*:\s*)+/gi, '').trim();

  // Strip redundant trailing Vacancy/Posts/Recruitment
  postName = postName.replace(/\s*(?:Vacancy|Recruitment|Posts|Post)\s*(?:202[4-9]|2030)?\s*$/i, '');

  let cleanOrg = organization;
  if (cleanOrg && postName.toLowerCase().includes(cleanOrg.toLowerCase())) {
    cleanOrg = '';
  }

  const subject = sanitizeAndDeduplicateTitle(`${stateStr}${cleanOrg ? cleanOrg + ' ' : ''}${postName}`);
  const combinedText = `${subject} ${category || ''}`.toLowerCase();
  const vacStr = (vacancyCount && parseInt(vacancyCount, 10) > 0) ? `(${vacancyCount} Posts)` : '';
  const hasSubjectYear = /202[4-9]|2030/.test(subject);
  const hasRecruitmentWord = /\b(recruitment|vacancy|bharti)\b/i.test(subject);

  let baseDesc = '';
  const cleanSubject = subject.replace(/\s*(?:Admission|Online Form|Result|Admit Card|Answer Key)\s*$/gi, '').trim();

  if (combinedText.includes('result') || combinedText.includes('score card') || combinedText.includes('merit list')) {
    baseDesc = `${cleanSubject} Result ${hasSubjectYear ? '' : year} has been declared. Check direct score card link, cut off marks, merit list, and official notice at Digital Home.`;
  } else if (combinedText.includes('admit') || combinedText.includes('hall ticket')) {
    baseDesc = `${cleanSubject} Admit Card ${hasSubjectYear ? '' : year} is released. Download official hall ticket, check exam date, shift timings, and instructions at Digital Home.`;
  } else if (combinedText.includes('answer key')) {
    baseDesc = `${cleanSubject} Answer Key ${hasSubjectYear ? '' : year} released. Download question paper response sheet PDF and submit objections at Digital Home.`;
  } else if (combinedText.includes('admission') || combinedText.includes('entrance')) {
    baseDesc = `${cleanSubject} Admission Form ${hasSubjectYear ? '' : year} is active. Check eligibility criteria, seat details, important dates, and apply online at Digital Home.`;
  } else {
    const recLabel = hasRecruitmentWord ? '' : ' Recruitment';
    const yrLabel = hasSubjectYear ? '' : ` ${year}`;
    baseDesc = `${subject} ${vacStr}${recLabel}${yrLabel} notification released. Check eligibility criteria, age limit, salary details, and apply online form before last date at Digital Home.`;
  }

  baseDesc = sanitizeAndDeduplicateTitle(baseDesc);

  // Cleanly truncate at word boundary within 158 characters
  if (baseDesc.length > 158) {
    const words = baseDesc.split(/\s+/);
    let fitted = '';
    for (const w of words) {
      if ((fitted + ' ' + w).length > 154) break;
      fitted = fitted ? `${fitted} ${w}` : w;
    }
    baseDesc = fitted ? `${fitted}...` : baseDesc.slice(0, 155) + '...';
  }

  return baseDesc;
}

/**
 * Generates Google-compliant FAQPage JSON-LD schema for Rich Snippets
 */
function generateJobFaqSchema(meta) {
  const { jobName, year, vacancyCount, qualification, lastDate, board, applyUrl } = meta;

  const faqs = [
    {
      question: `What is the last date to apply online for ${jobName} Recruitment ${year}?`,
      answer: `The official last date to submit online application for ${jobName} is ${lastDate}. Candidates are advised to submit forms before the deadline to avoid server rush.`
    },
    {
      question: `What is the eligibility qualification required for ${jobName}?`,
      answer: `Candidates must possess ${qualification} from a recognized board or university. Please check the official notification PDF for post-wise detailed eligibility.`
    },
    {
      question: `What is the age limit for ${jobName} ${year}?`,
      answer: `The minimum age is generally 18 years and maximum age is as prescribed in the official circular. Category-wise age relaxations apply for OBC (3 years), SC/ST (5 years), and PwD (10 years) candidates.`
    },
    {
      question: `How many total vacancies are announced for ${jobName}?`,
      answer: vacancyCount
        ? `A total of ${vacancyCount} vacancies have been notified for ${jobName} Recruitment ${year} under ${board}.`
        : `Vacancies for ${jobName} are announced as per the official recruitment gazette issued by ${board}. Refer to the vacancy breakdown table for category details.`
    },
    {
      question: `How to apply online for ${jobName} Recruitment ${year}?`,
      answer: `Visit the official portal at ${applyUrl}, register with your mobile number & email, fill in educational details, upload photo and signature, pay the examination fee online, and download the confirmation page.`
    }
  ];

  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    'mainEntity': faqs.map(f => ({
      '@type': 'Question',
      'name': f.question,
      'acceptedAnswer': {
        '@type': 'Answer',
        'text': f.answer
      }
    }))
  };
}

module.exports = {
  sanitizeAndDeduplicateTitle,
  sanitizeJobSlug,
  parseJobMetadata,
  buildHighCtrJobTitle,
  buildHighCtrMetaDesc,
  generateJobFaqSchema
};
