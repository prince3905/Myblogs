const axios = require('axios');
const mongoose = require('mongoose');

// Google Autocomplete Endpoint (Firefox client returns clean JSON array)
const GOOGLE_SUGGEST_URL = 'https://suggestqueries.google.com/complete/search?client=firefox';

/**
 * High-CTR, Zero-KD Curated Seed Topics organized by Intent:
 * [WHAT] -> In-depth Explainers
 * [HOW]  -> Step-by-Step Application & Verification Guides
 * [WHY]  -> Rules, Scrutiny & Rejection Prevention
 * [BEST] -> High-Paying / Low Competition Listicles
 */
const CURATED_JOB_SEEDS = {
  // 🇮🇳 INDIAN SARKARI GUIDES
  indian: {
    what: [
      'What is Central Government Pay Matrix Level 7 In-Hand Salary & Perks? (2026 Complete Breakdown)',
      'What is Gazetted vs Non-Gazetted Officer in Indian Government? Roles, Powers & Salary Compared',
      'What Documents Are Required for State PSC Document Verification? (Avoid Instant Form Rejection)',
      'What is Difference Between Permanent Commission and Short Service Commission in Indian Defence?',
      'What is UPSC Civil Services Cadre Allocation Policy & How Home Cadre Is Decided?'
    ],
    how: [
      'How to Calculate Exact Age Limit & Cut-Off Date for Sarkari Job Forms (Zero Rejection Guide)',
      'How to Correct Application Form Mistakes in Sarkari Portals After Final Submission (Step-by-Step)',
      'How to Prepare for UPSC Prelims While Working Full-Time (Realistic Daily Study Timetable 2026)',
      'How to Claim OBC Non-Creamy Layer (NCL) Certificate & Income Criteria for Central Jobs',
      'How to Clear Physical Standard Test (PST) and Medical Fitness for Police & Defence Recruitment'
    ],
    why: [
      'Why Sarkari Job Application Forms Get Rejected in Scrutiny: Top 7 Common Errors to Avoid',
      'Why UPS (Unified Pension Scheme) vs NPS Matters for New Government Employees in 2026',
      'Why Candidates Fail in Railway RRB & Police Medical Tests: Medical Disqualification Rules Explained',
      'Why EWS Certificate Gets Rejected in Central Recruitment: Valid Date, Format & Authority Guide'
    ],
    best: [
      'Top 10 High-Paying Government Jobs in India Without Any Interview (Direct Merit Selection 2026)',
      'Best Central Government Jobs for Women Offering High Pay Scale & Work-Life Balance',
      'Best Indian State PSC Exams With Low Competition & High Vacancy Ratios in 2026',
      'Top 5 Highest Paying Public Sector (PSU) Maharatna Jobs for Engineers & Science Graduates'
    ]
  },

  // 🌍 GLOBAL & EXPAT GOVERNMENT PATHWAYS
  global: {
    what: [
      'What is United Nations (UN) Young Professionals Programme (YPP)? Complete Eligibility for Indians',
      'What is USAJOBS Pathways Internship & Expat Hiring System? Step-by-Step Eligibility Guide',
      'What is UK Civil Service Fast Stream & Can International Candidates Apply? (Official Criteria)',
      'What Are The Working Hours, Tax Rules & Expat Benefits in Dubai & UAE Government Ministries?'
    ],
    how: [
      'How to Apply for WHO (World Health Organization) Government Healthcare Careers from India',
      'How to Get Police Clearance Certificate (PCC) for Foreign Government & Expat Job Visas in India',
      'How to Register on UAE Ministry of Health (MOH) Portal for Government Medical Jobs 2026',
      'How to Format a International Standard CV for UN & World Bank Government Vacancies'
    ],
    why: [
      'Why Gulf Government Jobs Offer 100% Tax-Free Salary: Expat Savings, Visa & Reality Explained',
      'Why International Government Job Applications Get Rejected in Automated ATS Scanners'
    ],
    best: [
      'Top 7 Foreign Government Jobs That Offer Verified Work Visa Sponsorship for Indian Citizens',
      'Best High-Paying Multilateral Public Sector Careers at UN, World Bank & IMF (2026 Guide)'
    ]
  }
};

/**
 * Scrape Google Autocomplete for real-time long-tail search queries
 */
async function fetchGoogleAutocompleteQueries(queryPrefix) {
  try {
    const res = await axios.get(GOOGLE_SUGGEST_URL, {
      params: { q: queryPrefix, hl: 'en' },
      timeout: 5000,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
      }
    });

    if (Array.isArray(res.data) && Array.isArray(res.data[1])) {
      return res.data[1]
        .filter(q => typeof q === 'string' && q.length > 15 && q.split(' ').length >= 4)
        .slice(0, 8);
    }
  } catch (err) {
    // Graceful fallback to null
  }
  return [];
}

/**
 * Check if a topic was already published in BlogPost within the last 90 days
 */
async function isTopicAlreadyPublished(topicTitle) {
  if (mongoose.connection.readyState !== 1) return false;
  const BlogPost = mongoose.model('BlogPost');
  const ninetyDaysAgo = new Date(Date.now() - 90 * 24 * 60 * 60 * 1000);

  const stopWords = new Set(['what', 'how', 'why', 'best', 'top', 'the', 'and', 'for', 'are', 'with', 'from', 'guide', 'complete', 'updated', '2025', '2026']);
  const tokens = topicTitle
    .replace(/[^a-zA-Z0-9\s]/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(w => w.length >= 3 && !stopWords.has(w.toLowerCase()))
    .slice(0, 4);

  if (tokens.length === 0) return false;

  const tokenConditions = tokens.map(t => ({
    title: new RegExp(`\\b${t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'i')
  }));

  const existing = await BlogPost.findOne({
    createdAt: { $gte: ninetyDaysAgo },
    $and: tokenConditions
  }).select('_id title slug').lean();

  return Boolean(existing);
}

/**
 * Discover the next high-value, un-published Job Guide topic
 * Scans all intents before falling back to autocomplete, and returns null
 * if all topics were recently published (never republish duplicate guides).
 * @param {'indian' | 'global'} targetRegion - 'indian' or 'global'
 */
async function discoverNextJobGuideTopic(targetRegion = 'indian') {
  const region = targetRegion === 'global' ? 'global' : 'indian';
  const seedsByIntent = CURATED_JOB_SEEDS[region];
  const intents = ['what', 'how', 'why', 'best'].sort(() => Math.random() - 0.5);

  // 1. Check ALL intents for an unpublished curated seed topic
  for (const intent of intents) {
    const seedList = seedsByIntent[intent] || [];
    const shuffledSeeds = [...seedList].sort(() => Math.random() - 0.5);
    for (const seed of shuffledSeeds) {
      const alreadyDone = await isTopicAlreadyPublished(seed);
      if (!alreadyDone) {
        return {
          topic: seed,
          intent: intent.toUpperCase(),
          region: region
        };
      }
    }
  }

  // 2. Second priority: Query Google Autocomplete across intents for complete queries
  for (const intent of intents) {
    const seedPrefix = region === 'indian'
      ? `sarkari job ${intent}`
      : `government jobs ${intent}`;

    const liveSuggestions = await fetchGoogleAutocompleteQueries(seedPrefix);
    for (const suggestion of liveSuggestions) {
      const clean = suggestion.trim();
      if (clean.split(/\s+/).length < 5) continue;
      if (/\b(what|are|is|how|why|to|for|in|of)\s*$/i.test(clean)) continue;
      const capitalized = clean.charAt(0).toUpperCase() + clean.slice(1);
      const candidateTopic = `${capitalized} (Complete 2026 Guide)`;
      const alreadyDone = await isTopicAlreadyPublished(candidateTopic);
      if (!alreadyDone) {
        return {
          topic: candidateTopic,
          intent: intent.toUpperCase(),
          region: region
        };
      }
    }
  }

  // 3. Do NOT force-republish already-published guides as duplicates
  return null;
}

module.exports = {
  discoverNextJobGuideTopic,
  isTopicAlreadyPublished,
  CURATED_JOB_SEEDS
};
