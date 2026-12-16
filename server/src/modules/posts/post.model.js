const mongoose = require('mongoose');
const { calculateSeoScore } = require('../../shared/utils/seoAuditor');
const { seoEngineSchema } = require('../seo/seoEngine.schema');
require('../liveAlerts/liveAlert.model');
require('./webstory.model');

const blogPostSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true },
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true },
    excerpt: { type: String, required: true, trim: true, maxlength: 3000 },
    content: { type: String, required: true },
    featuredImage: { type: String, trim: true, default: '' },
    category: { type: String, required: true, trim: true },
    tags: { type: [String], default: [] },
    status: { type: String, enum: ['draft', 'published'], default: 'draft' },
    seoTitle: { type: String, trim: true, default: '' },
    seoDescription: { type: String, trim: true, default: '' },
    seoKeywords: { type: [String], default: [] },
    focusKeyword: { type: String, trim: true, default: '' },
    seoScore: { type: Number, default: 0 },
    canonicalUrl: { type: String, trim: true, default: '' },
    isGlobal: { type: Boolean, default: false, index: true },
    isIndexable: { type: Boolean, default: true, index: true },
    indexingPriority: { type: String, enum: ['URGENT', 'NORMAL', 'LOW'], default: 'NORMAL', index: true },
    seoEngine: { type: seoEngineSchema, default: () => ({ isAutoMode: true }) },
    publishedAt: { type: Date, default: null },
    readingTime: { type: Number, default: 1 },
    views: { type: Number, default: 0 },
    likes: { type: Number, default: 0 },
    lastGscBoostAt: { type: Date, default: null },
    sponsored: { type: Boolean, default: false },
    affiliateDisclosure: { type: Boolean, default: false },
    rating: { type: Number, min: 1, max: 5, default: null },
    author: { type: String, trim: true, default: 'Harry Prince' },
    videoUrl: { type: String, trim: true, default: '' },
    translations: {
      en: {
        title: { type: String, default: '' },
        content: { type: String, default: '' },
        excerpt: { type: String, default: '' },
        seoTitle: { type: String, default: '' },
        seoDescription: { type: String, default: '' }
      }
    }
  },
  { timestamps: true }
);

blogPostSchema.pre('save', async function (next) {
  try {
    const post = this;

    // Auto-calculate High-Demand Indexing Priority
    try {
      const { calculateIndexingPriority } = require('../seo/seoAutomation.hook');
      post.indexingPriority = calculateIndexingPriority(post.title, post.author, post.category);
    } catch (prioErr) {}

    // Mandatory Competitor Sanitizer: Scrub all competitor text & hidden links before ANY post is saved or published
    function purgeCompetitorTrace(str = '') {
      if (!str || typeof str !== 'string') return str;
      let cleaned = str;
      // Replace all competitor href links
      cleaned = cleaned.replace(/href=["']https?:\/\/(?:www\.)?(?:sarkariresult|freejobalert|sarkariexam|jobalerts)\.com[^"']*["']/gi, 'href="https://www.digitalhomeblog.in/job-alerts"');
      cleaned = cleaned.replace(/href=["']https?:\/\/[^"']*(?:sarkariresult|freejobalert|sarkariexam|jobalerts)[^"']*["']/gi, 'href="https://www.digitalhomeblog.in/job-alerts"');
      cleaned = cleaned
        .replace(/sarkari\s*result\s*official\s*(?:website|app|portal|tools?)/gi, 'Digital Home Official Portal')
        .replace(/sarkari\s*result\s*(?:tools?|resizer|cropper|compressor)/gi, 'Student Utility Tools')
        .replace(/sarkari\s*result/gi, 'Digital Home Portal')
        .replace(/sarkariresult/gi, 'Digital Home')
        .replace(/sarkari\s*resut/gi, 'Digital Home')
        .replace(/sarkari\s*reult/gi, 'Digital Home')
        .replace(/freejobalert/gi, 'Digital Home')
        .replace(/sarkariexam/gi, 'Digital Home')
        .replace(/jobalerts\.com/gi, 'digitalhomeblog.in');
      cleaned = cleaned.replace(/www\.sarkariresult\.com/gi, 'www.digitalhomeblog.in');
      cleaned = cleaned.replace(/sarkariresult\.com/gi, 'digitalhomeblog.in');
      cleaned = cleaned.replace(/freejobalert\.com/gi, 'digitalhomeblog.in');
      cleaned = cleaned.replace(/sarkariexam\.com/gi, 'digitalhomeblog.in');

      // Prettify Whitespace & Remove Faltu Symbols (#||:||, ||, ::, (Link: ), empty tags)
      cleaned = cleaned
        .replace(/#\|\|:\|\|/gi, '')
        .replace(/\|\|+/g, ' ')
        .replace(/::+/g, ':')
        .replace(/\s*\(Link:\s*\)/gi, '')
        .replace(/\s*\(Link:\s*([^\)]+)\)/gi, (match, p1) => {
          const uniqueLinks = Array.from(new Set(p1.split(',').map(l => l.trim()))).filter(Boolean);
          if (uniqueLinks.length === 0) return '';
          return ` (Link: ${uniqueLinks.join(', ')})`;
        })
        .replace(/<p>\s*(?:&nbsp;|<br\s*\/?>)?\s*<\/p>/gi, '')
        .replace(/<p>\s*:\s*<\/p>/gi, '')
        .replace(/<p>\s*\|+\s*<\/p>/gi, '')
        .replace(/\n{3,}/g, '\n\n');

      return cleaned;
    }

    if (post.title) post.title = purgeCompetitorTrace(post.title);
    if (post.excerpt) post.excerpt = purgeCompetitorTrace(post.excerpt);
    if (post.content) post.content = purgeCompetitorTrace(post.content);
    if (post.seoTitle) post.seoTitle = purgeCompetitorTrace(post.seoTitle);
    if (post.seoDescription) post.seoDescription = purgeCompetitorTrace(post.seoDescription);
    if (Array.isArray(post.tags)) {
      post.tags = post.tags.map(t => purgeCompetitorTrace(t));
    }

    // Water-Tight Pre-Save De-Duplication Interceptor: Prevent duplicate topic posts from EVER entering DB
    if (post.isNew) {
      const stopWords = [
        'online', 'form', 'recruitment', 'bharti', 'barti', 'apply', '2024', '2025', '2026', '2027',
        'various', 'post', 'posts', 'vacancies', 'vacancy', 'direct', 'link', 'step', 'process',
        'full', 'latest', 'news', 'admit', 'card', 'result', 'extended', 'notice', 'exam', 'now',
        'official', 'portal', 'website', 'notification', 'pdf', 'update', 'updates'
      ];
      const cleanTitle = (post.title || '').toLowerCase().replace(/[^a-z0-9\s]+/g, '');
      const titleWords = cleanTitle.split(/\s+/).filter(w => w.length > 2 && !stopWords.includes(w));
      const topicKey = titleWords.slice(0, 2).join(' ');

      if (topicKey && topicKey.length >= 3) {
        const fourteenDaysAgo = new Date();
        fourteenDaysAgo.setDate(fourteenDaysAgo.getDate() - 14);

        const existingDup = await mongoose.model('BlogPost').findOne({
          _id: { $ne: post._id },
          publishedAt: { $gte: fourteenDaysAgo },
          $or: [
            { slug: new RegExp(topicKey.replace(/\s+/g, '-'), 'i') },
            { title: new RegExp(topicKey.replace(/\s+/g, '.*'), 'i') }
          ]
        });

        if (existingDup) {
          console.warn(`[Pre-Save De-Duplication Interceptor] Intercepted & Blocked duplicate DB save for topic "${topicKey}" (Existing Post ID: ${existingDup._id})`);
          const dupErr = new Error(`[Pre-Save De-Duplication Interceptor] Aborting DB Save: Post for topic "${topicKey}" already exists.`);
          dupErr.code = 'DUPLICATE_TOPIC_REJECTED';
          return next(dupErr);
        }
      }
    }

    if (post.content) {
      let content = post.content || '';

      // Auto-optimize image ALT tags for Google Image Search
      try {
        const { fixContentImagesSeo } = require('../../shared/utils/imageSeoFixer');
        const imgSeo = fixContentImagesSeo(content, post.title);
        content = imgSeo.content;
        post.content = content;
      } catch (imgErr) {}

      // Check if post is a Sarkari Job / Exam post
      const isJobCategory = (post.category || '').toLowerCase().includes('sarkari') || (post.category || '').toLowerCase().includes('job');
      const isJobTitle = /(recruitment|vacancy|vacancies|online form|admit card|answer key|result|cutoff|merit list|पद|भर्ती|परीक्षा|अधिसूचना|sarkari)/i.test(post.title || '');
      const isJobPost = isJobCategory || isJobTitle;

      // Find the matched alert for metadata
      let boardName = 'Official Board';
      let lastDate = 'अधिसूचना देखें';
      let totalVacancy = 'विभिन्न पद (Various Posts)';
      let alertObj = null;

      try {
        const LiveAlert = mongoose.model('LiveAlert');
        const getCleanAlertTitle = (rawTitle = '') => {
          return rawTitle
            .replace(/\([^)]*\)/g, '')
            .replace(/\b(Direct Link|Apply Online Now|Step by Step|Check Now|Download Now|Online Form|Notification)\b/gi, '')
            .split(/[:|-]/)[0]
            .replace(/\s+/g, ' ')
            .trim();
        };

        const cleanTitle = getCleanAlertTitle(post.title);

        // 1. Direct sourceAlert reference if present
        if (post.sourceAlert) {
          alertObj = await LiveAlert.findById(post.sourceAlert);
        }

        // 2. Exact clean title match (highest accuracy)
        if (!alertObj) {
          alertObj = await LiveAlert.findOne({ title: cleanTitle });
        }

        // 3. Match by canonicalUrl / sourceUrl
        if (!alertObj && (post.sourceUrl || post.canonicalUrl)) {
          alertObj = await LiveAlert.findOne({
            $or: [
              ...(post.sourceUrl ? [{ sourceUrl: post.sourceUrl }] : []),
              ...(post.canonicalUrl ? [{ sourceUrl: post.canonicalUrl }] : [])
            ]
          });
        }

        // 4. Specific multi-word prefix regex match (at least 2-3 words, NEVER a loose 1-word fallback)
        if (!alertObj) {
          const words = cleanTitle.split(/\s+/).filter(w => w.length > 2);
          if (words.length >= 2) {
            const multiWordPrefix = words.slice(0, 3).join(' ');
            if (multiWordPrefix.length >= 8) {
              const escapedKey = multiWordPrefix.replace(/[-\/\\^$*+?.()|[\]{}]/g, '\\$&');
              alertObj = await LiveAlert.findOne({ title: { $regex: new RegExp(escapedKey, 'i') } });
            }
          }
        }

        if (alertObj) {
          if (alertObj.boardName) boardName = alertObj.boardName.trim();
          if (alertObj.lastDate) lastDate = alertObj.lastDate.trim();
          
          const vacancyMatch = post.title.match(/(\d+)\s*(?:Post|Vacancy|Vacancy|पद|भर्ती)/i) || 
                               alertObj.title.match(/(\d+)\s*(?:Post|Vacancy|Vacancy|पद|भर्ती)/i);
          if (vacancyMatch) {
            totalVacancy = vacancyMatch[1] + ' पद';
          } else {
            const detailsMatch = alertObj.detailsText && alertObj.detailsText.match(/(?:Total Post|Total Vacancy|Total Vacancies|कुल पद)[:\s]*(\d+)/i);
            if (detailsMatch) {
              totalVacancy = detailsMatch[1] + ' पद';
            }
          }
        }
      } catch (alertErr) {
        console.error('Failed to query LiveAlert for Highlights Box:', alertErr.message);
      }

      if (!lastDate || lastDate.toLowerCase().includes('check detail') || lastDate.toLowerCase().includes('check official')) {
        lastDate = 'अधिसूचना देखें (See Notice)';
      }

      // Highlights Box HTML block
      const highlightsBoxHtml = `\n<div class="ql-table-embed">
<div class="quick-highlights-box" style="margin: 25px 0; padding: 20px; border-radius: 12px; border: 2px solid #3b82f6; background-color: #eff6ff; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; box-shadow: 0 4px 6px -1px rgba(59, 130, 246, 0.08); text-align: left;">
  <h3 style="margin: 0 0 12px 0; color: #1e3a8a; font-size: 1.15rem; font-weight: 800; border: none; padding: 0; display: flex; align-items: center; gap: 8px;">
    📌 महत्वपूर्ण जानकारी (Quick Highlights)
  </h3>
  <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 12px;">
    <div style="background-color: #ffffff; padding: 12px; border-radius: 8px; border: 1px solid #dbeafe; text-align: center; box-shadow: 0 1px 2px rgba(0,0,0,0.02);">
      <span style="display: block; font-size: 0.725rem; color: #6b7280; font-weight: 600; text-transform: uppercase; letter-spacing: 0.5px;">विभाग (Board)</span>
      <strong style="font-size: 0.925rem; color: #1e40af; display: block; margin-top: 4px; font-weight: 700;">${boardName}</strong>
    </div>
    <div style="background-color: #ffffff; padding: 12px; border-radius: 8px; border: 1px solid #dbeafe; text-align: center; box-shadow: 0 1px 2px rgba(0,0,0,0.02);">
      <span style="display: block; font-size: 0.725rem; color: #6b7280; font-weight: 600; text-transform: uppercase; letter-spacing: 0.5px;">कुल पद (Total Vacancies)</span>
      <strong style="font-size: 0.925rem; color: #059669; display: block; margin-top: 4px; font-weight: 700;">${totalVacancy}</strong>
    </div>
    <div style="background-color: #ffffff; padding: 12px; border-radius: 8px; border: 1px solid #dbeafe; text-align: center; box-shadow: 0 1px 2px rgba(0,0,0,0.02);">
      <span style="display: block; font-size: 0.725rem; color: #6b7280; font-weight: 600; text-transform: uppercase; letter-spacing: 0.5px;">अंतिम तिथि (Last Date)</span>
      <strong style="font-size: 0.925rem; color: #dc2626; display: block; margin-top: 4px; font-weight: 700;">${lastDate}</strong>
    </div>
  </div>
</div>
</div>\n`;

      // A. Convert markdown heading markers to HTML tags if leaked/unescaped
      content = content.replace(/<p>\s*##\s+(.*?)<\/p>/gi, '<h2>$1</h2>');
      content = content.replace(/<p>\s*###\s+(.*?)<\/p>/gi, '<h3>$1</h3>');
      content = content.replace(/<p>\s*####\s+(.*?)<\/p>/gi, '<h4>$1</h4>');
      content = content.replace(/^(?:<p>)?##\s+(.*?)(?:<\/p>)?$/gm, '<h2>$1</h2>');
      content = content.replace(/^(?:<p>)?###\s+(.*?)(?:<\/p>)?$/gm, '<h3>$1</h3>');

      // B. Convert markdown bold/italic tags to HTML strong/em
      content = content.replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>');
      content = content.replace(/\*(.*?)\*/g, '<em>$1</em>');
      content = content.replace(/__(.*?)__/g, '<strong>$1</strong>');

      // C. Remove stray markdown table separators and triple pipes
      content = content.replace(/\|{2,}/g, '');
      content = content.replace(/\|-+\|/g, '');
      content = content.replace(/\|[\s-]*\|/g, '');

      // D. Fix stray list dashes and dots
      content = content.replace(/<p>\s*[-*•]\s+(.*?)<\/p>/gi, '<li>$1</li>');
      content = content.replace(/<p>\s*[-*•]\s+/gi, '<p>• ');

      // E. Clean up multiple empty lines, duplicate spacing, and trailing breaks
      content = content.replace(/(?:<p>&nbsp;<\/p>\s*){2,}/gi, '<p>&nbsp;</p>');
      content = content.replace(/(?:<p><br\s*\/?>\s*<\/p>\s*){2,}/gi, '<p><br></p>');
      content = content.replace(/(?:<br\s*\/?>\s*){2,}/gi, '<br>');
      content = content.replace(/[ \t]{3,}/g, ' '); // Normalize spaces but keep line breaks

      // F. Auto Interlink Engine: Ensure every post contains links to other relevant published posts in the SAME category
      if (!content.includes('related-posts-box')) {
        try {
          const categoryFilter = post.category ? { category: post.category } : {};
          let recentOtherPosts = await mongoose.model('BlogPost').find({
            _id: { $ne: post._id },
            ...categoryFilter,
            status: 'published'
          }).sort({ publishedAt: -1 }).limit(3).lean();

          if (!recentOtherPosts || recentOtherPosts.length === 0) {
            recentOtherPosts = await mongoose.model('BlogPost').find({
              _id: { $ne: post._id },
              status: 'published'
            }).sort({ publishedAt: -1 }).limit(3).lean();
          }

          if (recentOtherPosts && recentOtherPosts.length > 0) {
            const catLower = (post.category || '').toLowerCase();
            let relatedTitle = '📢 यह भी पढ़ें (Related Articles & Guides):';
            if (catLower.includes('sarkari') || catLower.includes('job')) {
              relatedTitle = '📢 यह भी पढ़ें (Related Job Updates & Recruitment):';
            } else if (catLower.includes('finance') || catLower.includes('money') || catLower.includes('business')) {
              relatedTitle = '📢 यह भी पढ़ें (Related Finance & Investment Guides):';
            } else if (catLower.includes('tech') || catLower.includes('tutorial')) {
              relatedTitle = '📢 यह भी पढ़ें (Related Tech & Software Tutorials):';
            } else if (catLower.includes('ai') || catLower.includes('tool')) {
              relatedTitle = '📢 यह भी पढ़ें (Related AI & Web Tools Guides):';
            } else if (catLower.includes('health') || catLower.includes('wellness')) {
              relatedTitle = '📢 यह भी पढ़ें (Related Health & Wellness Tips):';
            }

            const linksHtml = recentOtherPosts.map(p => {
              const catSlug = (p.category || 'blog').toLowerCase().replace(/[^a-z0-9]+/g, '-');
              const postUrl = `https://www.digitalhomeblog.in/blog/${catSlug}/${p.slug}`;
              return `<li style="margin-bottom: 6px;"><a href="${postUrl}" style="color: #2563eb; text-decoration: underline; font-weight: 600;" target="_blank" rel="noopener noreferrer">${p.title}</a></li>`;
            }).join('\n');

            const relatedBox = `\n<div class="ql-table-embed">\n<div class="related-posts-box" style="margin: 25px 0; padding: 15px 20px; background: #f8fafc; border-left: 4px solid #2563eb; border-radius: 8px;">\n  <strong style="color: #1e293b; font-size: 1rem; display: block; margin-bottom: 8px;">${relatedTitle}</strong>\n  <ul style="margin: 0; padding-left: 20px; color: #2563eb;">\n${linksHtml}\n  </ul>\n</div>\n</div>\n`;

            content = content + relatedBox;
          }
        } catch (relErr) {
          console.error('Failed to append related posts interlinks:', relErr.message);
        }
      }

      content = content.replace(/<p>If you found this helpful, also check out our guide on[^]*?for more details.<\/p>\s*/gi, '');
      content = content.replace(/<p>For more information, read our article on[^]*?\.<\/p>\s*/gi, '');
      content = content.replace(/If you found this helpful, also check out our guide on[^]*?for more details\.\s*/gi, '');
      content = content.replace(/For more information, read our article on[^]*?\.\s*/gi, '');

      // 0. Remove any old quick highlights or promo blocks
      content = content.replace(/<div[^>]*class=["'](?:ql-table-embed\s+)?quick-highlights-box["'][^]*?<\/div>\s*<\/div>/gi, '');
      content = content.replace(/📌 महत्वपूर्ण जानकारी[^]*?<\/div>\s*<\/div>\s*<\/div>/gi, '');

      content = content.replace(/<div[^>]*class=["'](?:ql-table-embed\s+)?games-promo-block["'][^]*?<\/div>\s*<\/div>/gi, '');
      content = content.replace(/<div[^>]*games-promo-block[^]*?<\/div>/gi, '');
      content = content.replace(/🎮[^]*?Play Free Brain Booster Games Now 🚀/gi, '');
      content = content.replace(/<div[^>]*class=["']ql-table-embed["']>\s*<div[^>]*class=["']games-promo-block["'][^]*?<\/div>\s*<\/div>/gi, '');

      content = content.replace(/<div[^>]*class=["']brand-authority-block["'][^]*?<\/div>/gi, '');
      content = content.replace(/यह महत्वपूर्ण जानकारी[^]*?डिजिटल होम ब्लॉग[^]*?<\/div>/gi, '');
      content = content.replace(/<div[^>]*brand-authority-block[^]*?<\/div>/gi, '');
      content = content.replace(/<div[^>]*class=["']ql-table-embed["']>\s*<div[^>]*class=["']brand-authority-block["'][^]*?<\/div>\s*<\/div>/gi, '');

      // Clean all repeated interlinking paragraphs (keep max 1 per post)
      const guideMatches = content.match(/<p[^>]*>[^]*?📌\s*<strong>संबंधित मुख्य गाइड:<\/strong>[^]*?<\/p>/gi);
      if (guideMatches && guideMatches.length > 1) {
        const firstGuide = guideMatches[0];
        content = content.replace(/<p[^>]*>[^]*?📌\s*<strong>संबंधित मुख्य गाइड:<\/strong>[^]*?<\/p>\s*/gi, '');
        content += '\n' + firstGuide + '\n';
      }

      const updateMatches = content.match(/<p[^>]*>[^]*?👉\s*<strong>नवीनतम भर्ती अपडेट:<\/strong>[^]*?<\/p>/gi);
      if (updateMatches && updateMatches.length > 1) {
        const firstUpdate = updateMatches[0];
        content = content.replace(/<p[^>]*>[^]*?👉\s*<strong>नवीनतम भर्ती अपडेट:<\/strong>[^]*?<\/p>\s*/gi, '');
        content += '\n' + firstUpdate + '\n';
      }

      // 1. Inject the highlights box ONLY for Sarkari Job Posts after the first paragraph
      if (isJobPost) {
        const firstPEnd = content.indexOf('</p>');
        if (firstPEnd !== -1) {
          content = content.slice(0, firstPEnd + 4) + '\n' + highlightsBoxHtml + '\n' + content.slice(firstPEnd + 4);
        } else {
          content = highlightsBoxHtml + '\n' + content;
        }
      }

      // Strip old search intent box so it upgrades to the new High-CTR clickable button layout
      content = content.replace(/<div[^>]*class=["']search-intent-box["'][^]*?<\/div>/gi, '');

      // Strip any existing "महत्वपूर्ण लिंक्स" / "Important Links" sections from content to avoid duplication
      content = content.replace(/<h[23][^>]*>[^<]*?(?:महत्वपूर्ण|Important|Useful)[^<]*?लिंक्स?[^<]*?<\/h[23]>([^]*?)(?=<h[23]|<div class=["'](?:search-intent-box|games-promo-block|brand-authority-block)["']|$)/gi, '');
      content = content.replace(/<h2>(?:महत्वपूर्ण लिंक्स?|Important Links?|Useful Links?|Some Useful Important Links|महत्वपूर्ण लिंक्स \(Important Direct Links\))<\/h2>([^]*?)(?=<h[23]|<div class=["'](?:search-intent-box|games-promo-block|brand-authority-block)["']|$)/gi, '');

      const { resolveOfficialUrls, isSarkariResultUrl } = require('../../shared/utils/officialDomainResolver');
      const resolvedUrls = isJobPost ? resolveOfficialUrls(post.title, alertObj, post.sourceUrl) : { apply: '', pdf: '', web: '' };
      const defaultApplyUrl = resolvedUrls.apply;
      const defaultPdfUrl = resolvedUrls.pdf;
      const defaultWebUrl = resolvedUrls.web;

      if (isJobPost) {
        // Auto-inject Hinglish Long-Tail Keyword Intent Box for Rank 1 Google Search with High-CTR Action Buttons
        const { injectNaturalKeywordBox } = require('../../shared/utils/naturalKeywordEngine');
        content = injectNaturalKeywordBox(content, post.title, post.focusKeyword, {
          apply: defaultApplyUrl,
          pdf: defaultPdfUrl,
          web: defaultWebUrl
        }, post.category || 'Sarkari Jobs & Exams');

        // 2. Prettify and place the "महत्वपूर्ण लिंक्स" (Important Links) buttons section strictly at the VERY BOTTOM of article
        const { generateSmartActionButtons } = require('../../shared/utils/smartButtonGenerator');
        const newSmartButtonsBlock = generateSmartActionButtons(post.title, resolvedUrls);

        // Append "महत्वपूर्ण लिंक्स" section strictly for Sarkari Job Posts
        content += `\n<h2>महत्वपूर्ण लिंक्स (Important Direct Links)</h2>${newSmartButtonsBlock}`;
      } else {
        // For Non-Sarkari Categories (Tech, Finance, Health, AI, News):
        // Auto-inject Category-specific search intent box
        const { injectNaturalKeywordBox } = require('../../shared/utils/naturalKeywordEngine');
        content = injectNaturalKeywordBox(content, post.title, post.focusKeyword, {}, post.category || 'Technology');
      }

      // 3. Create fresh games promotion block
      const gamesPromo = `\n<div class="ql-table-embed">\n<div class="games-promo-block" style="margin: 30px 0; padding: 24px; border-radius: 16px; border: 1px solid #e5e7eb; background: linear-gradient(135deg, #fef08a 0%, #fef9c3 100%); box-shadow: 0 10px 15px -3px rgba(0, 0, 0, 0.05); text-align: left; position: relative; overflow: hidden;">
  <div style="display: flex; align-items: flex-start; gap: 16px;">
    <div style="font-size: 32px; line-height: 1;">🎮</div>
    <div>
      <h3 style="margin: 0 0 8px 0; color: #854d0e; font-size: 1.25rem; font-weight: 800; border: none; padding: 0;">Preschool Learning & Brain Booster Games for Kids!</h3>
      <p style="margin: 0 0 16px 0; color: #a16207; font-size: 0.95rem; line-height: 1.6; font-weight: 500;">
        Apne bacho ki concentration, memory, aur problem-solving skills ko boost karne ke liye humare <strong>100% Free & Ad-Free educational games</strong> ko try karein. Kids-friendly UI ke sath banaya gaya jo learning ko fun banata hai!
      </p>
      <a href="/games" style="display: inline-block; padding: 10px 20px; background: #ca8a04; color: #ffffff; text-decoration: none; border-radius: 8px; font-weight: 700; font-size: 0.85rem; box-shadow: 0 4px 6px -1px rgba(133, 77, 14, 0.2);">Play Free Brain Booster Games Now 🚀</a>
    </div>
  </div>
</div>\n</div>\n`;

      // 5. Create category-appropriate fresh brand authority block
      let brandPromo = '';
      if (isJobPost) {
        brandPromo = `\n<div class="ql-table-embed">
<div class='brand-authority-block' style='margin-top: 30px; border-top: 1px solid #ccc; padding-top: 20px; font-family: inherit;'>
<p>यह महत्वपूर्ण जानकारी <strong><a href="/blog" style="margin: 2px 6px; display: inline-block; color: #4f46e5; text-decoration: none; font-weight: 700;">Digital Home Blog</a></strong> (डिजिटल होम ब्लॉग) द्वारा लाइव सिंक की गई है। हमारे पोर्टल पर आपको सबसे तेज <strong><a href="/category/sarkari-jobs-exams" style="margin: 2px 6px; display: inline-block; color: #4f46e5; text-decoration: none; font-weight: 700;">Government Job Vacancy & Result 2026</a></strong>, लेटेस्ट सरकारी नौकरियां, एडमिट कार्ड और रिजल्ट्स के डायरेक्ट लिंक्स मिलते हैं। इसके साथ ही देश-दुनिया, टेक्नोलॉजी और हेल्थ से जुड़े महत्वपूर्ण आर्टिकल्स पढ़ने के लिए हमारे <strong><a href="/" style="margin: 2px 6px; display: inline-block; color: #4f46e5; text-decoration: none; font-weight: 700;">Home</a></strong> aur <strong><a href="/blog" style="margin: 2px 6px; display: inline-block; color: #4f46e5; text-decoration: none; font-weight: 700;">Blog</a></strong> सेक्शन को जरूर एक्सप्लोर करें।</p>
</div>\n</div>\n`;
      } else {
        brandPromo = `\n<div class="ql-table-embed">
<div class='brand-authority-block' style='margin-top: 30px; border-top: 1px solid #ccc; padding-top: 20px; font-family: inherit;'>
<p>यह लेख <strong><a href="/blog" style="margin: 2px 6px; display: inline-block; color: #4f46e5; text-decoration: none; font-weight: 700;">Digital Home Blog</a></strong> के एक्सपर्ट्स द्वारा रिसर्च करके तैयार किया गया है। हम अपने पाठकों तक टेक, फाइनेंस, हेल्थ और ट्रेंडिंग न्यूज की सटीक जानकारियां पहुंचाते हैं। ऐसे ही उपयोगी आर्टिकल्स और गाइड्स पढ़ने के लिए हमारे <strong><a href="/" style="margin: 2px 6px; display: inline-block; color: #4f46e5; text-decoration: none; font-weight: 700;">Home</a></strong> aur <strong><a href="/blog" style="margin: 2px 6px; display: inline-block; color: #4f46e5; text-decoration: none; font-weight: 700;">Blog</a></strong> सेक्शन को जरूर एक्सप्लोर करें।</p>
</div>\n</div>\n`;
      }

      content += gamesPromo + brandPromo;

      // 6. Format and wrap tables cleanly using Cheerio
      const cheerio = require('cheerio');
      const $ = cheerio.load(content, null, false);

      $('table').each((i, table) => {
        $(table).addClass('comparison-table');
        $(table).attr('style', "width: 100%; border-collapse: collapse; margin: 20px 0; font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; font-size: 14px; color: #374151; background-color: #ffffff; border: 1px solid #E5E7EB; border-radius: 8px; box-shadow: 0 1px 3px rgba(0,0,0,0.05); overflow: hidden;");
        $(table).find('th').attr('style', "border: 1px solid #E5E7EB; padding: 12px 16px; text-align: left; font-weight: 600; color: #111827; background-color: #F9FAFB;");
        $(table).find('td').attr('style', "border: 1px solid #E5E7EB; padding: 12px 16px; color: #374151;");
        
        // Auto-fix ONLY explicit placeholder text in non-label cells (col > 0) strictly for Sarkari job posts with a valid official PDF URL!
        if (isJobPost && defaultPdfUrl && defaultPdfUrl.startsWith('http')) {
          $(table).find('tr').each((rIdx, trEl) => {
            $(trEl).find('td').each((tdIdx, tdEl) => {
              // NEVER touch the first column (labels/categories/post names/event names)
              if (tdIdx === 0) return;

              const cellText = $(tdEl).text().trim();
              // Check if cell is strictly a placeholder phrase (e.g. "Check Detail Page", "Check Notification", "चेक डिटेल")
              const isPlaceholder = /^(check|चेक)\s*(detail|official|page|notification|notice|डिटेल|पेज|नोटिफिकेशन)?$/i.test(cellText) ||
                                   /^(click here|यहाँ देखें|यहाँ क्लिक करें|check now)$/i.test(cellText) ||
                                   cellText === 'चेक डिटेल' ||
                                   cellText === 'अधिसूचना देखें';

              if (isPlaceholder) {
                $(tdEl).html(`<a href="${defaultPdfUrl}" target="_blank" rel="noopener noreferrer" style="color: #2563eb; font-weight: 700; text-decoration: underline; display: inline-flex; align-items: center; gap: 4px;">अधिसूचना देखें (Notice Out 📄)</a>`);
              }
            });
          });
        }

        if (!$(table).parent().hasClass('ql-table-embed')) {
          $(table).wrap('<div class="ql-table-embed"></div>');
        }
      });

      // Scrub ANY remaining sarkariresult links in the entire DOM!
      $('a').each((_, aEl) => {
        let href = $(aEl).attr('href') || '';
        const text = $(aEl).text().trim().toLowerCase();

        if (isSarkariResultUrl(href) || href === '#' || href === '/job-alerts' || href.includes('digitalhomeblog.in/job-alerts')) {
          if (text.includes('apply') || text.includes('आवेदन') || text.includes('ऑनलाइन')) {
            href = defaultApplyUrl;
          } else if (text.includes('notification') || text.includes('अधिसूचना') || text.includes('pdf') || text.includes('notice')) {
            href = defaultPdfUrl;
          } else {
            href = defaultWebUrl;
          }
          $(aEl).attr('href', href);
          $(aEl).attr('target', '_blank');
          $(aEl).attr('rel', 'noopener noreferrer');
        }
      });

      // 7. Auto-Enrich Content Images with Keyword-Rich ALT Tags for Google Image Search
      $('img').each((i, img) => {
        if (!$(img).attr('alt') || $(img).attr('alt').trim() === '') {
          $(img).attr('alt', `${post.title} - Image ${i + 1}`);
        }
        if (!$(img).attr('title')) {
          $(img).attr('title', post.title);
        }
        if (!$(img).attr('loading')) {
          $(img).attr('loading', 'lazy');
        }
      });

      post.content = $.html();
    }

    // Ensure seoDescription is filled if not provided
    if (!post.seoDescription) {
      const contentClean = (post.content || '').replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
      post.seoDescription = contentClean.slice(0, 145) || post.excerpt || '';
    }
    // Calculate SEO score if not explicitly set
    if (!post.seoScore) {
      const audit = calculateSeoScore({
        title: post.title,
        content: post.content,
        seoTitle: post.seoTitle,
        seoDescription: post.seoDescription,
        slug: post.slug,
        tags: post.tags,
        excerpt: post.excerpt,
        canonicalUrl: post.canonicalUrl,
        focusKeyword: post.focusKeyword
      });
      post.seoScore = audit.score || 0;
      if (!post.focusKeyword && audit.focusKeyword) {
        post.focusKeyword = audit.focusKeyword;
      }
    }
  } catch (err) {
    console.error('Error calculating seoScore in post pre-save hook:', err.message);
  }
  next();
});

blogPostSchema.post('save', async function (doc) {
  // Sync associated WebStory status (draft vs published)
  try {
    const WebStory = mongoose.model('WebStory');
    await WebStory.updateMany({ post: doc._id }, { $set: { status: doc.status } });
  } catch (storyErr) {
    console.error('[WebStory Sync] Failed to sync status in post-save hook:', storyErr.message);
  }

  if (doc.status === 'published' && doc.isIndexable !== false && doc.isGlobal !== true) {
    const catUrl = (doc.category || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '') || 'sarkari-jobs-exams';
    const postUrl = `https://www.digitalhomeblog.in/blog/${catUrl}/${doc.slug}`;

    // 1. Conditional Priority Auto-Indexing Notification
    try {
      const { dispatchSeoIndexing } = require('../seo/seoAutomation.hook');
      console.log(`[Auto-Indexing Pipeline] Processing conditional index ping for published post: ${postUrl}`);
      
      dispatchSeoIndexing(doc, postUrl)
        .then((result) => {
          console.log(`[Auto-Indexing Pipeline] Ping result for "${doc.title}":`, result);
        })
        .catch(err => {
          console.warn('[Auto-Indexing Pipeline] Notice:', err.message);
        });
    } catch (err) {
      console.error('[Auto-Indexing Pipeline] Failed in post-save index notifier:', err.message);
    }

    // Auto Telegram Dispatch if enabled in SiteSeoConfig
    try {
      const SiteSeoConfig = require('../seo/siteSeoConfig.model');
      const seoConf = await SiteSeoConfig.getOrCreate();
      if (seoConf.autoDispatchTelegram) {
        const { sendTelegramMessage } = require('../../shared/services/telegramService');
        sendTelegramMessage({
          title: doc.seoEngine?.customMetaTitle || doc.title,
          category: doc.category || 'Sarkari Job',
          canonicalUrl: postUrl,
          slug: doc.slug,
          excerpt: doc.excerpt || ''
        }).catch(tgErr => console.warn('[Post Telegram Dispatch] Notice:', tgErr.message));
      }
    } catch (tgErr) {
      console.warn('[Post Telegram Dispatch] Warning:', tgErr.message);
    }

    // Auto Web Push Notification (Chrome & Mobile) for High-Demand URGENT Posts (capped at 3/day)
    try {
      const { calculateIndexingPriority } = require('../seo/seoAutomation.hook');
      const prio = doc.indexingPriority || calculateIndexingPriority(doc.title, '', doc.category);
      if (prio === 'URGENT') {
        const { sendPushNotification } = require('../../shared/services/pushNotificationService');
        sendPushNotification(doc, { isAuto: true }).catch(() => {});
      }
    } catch (pushErr) {}

    // 2. Two-Way Internal Linking Builder
    try {
      require('../settings/settings.model'); // Ensure Settings model schema is loaded
      const Settings = mongoose.model('Settings');
      const linkSetting = await Settings.findOne({ key: 'disableTwoWayLinking' });
      const isLinkDisabled = linkSetting ? linkSetting.value === true : false; // Default to active (false)
      
      if (isLinkDisabled) {
        console.log('[Two-Way Linking] Auto-linking skipped: Two-Way Internal Linking is disabled in settings.');
      } else {
        const { addTwoWayInternalLink } = require('../../shared/utils/linkBuilder');
        await addTwoWayInternalLink(doc);
      }
    } catch (linkErr) {
      console.error('[Two-Way Linking] Failed in post-save linking builder:', linkErr.message);
    }

    // 4. Auto Image ALT SEO Telemetry Log
    try {
      const { logAutomation } = require('../../shared/utils/automationLogger');
      logAutomation({
        service: 'SEO_INDEXING',
        level: 'SUCCESS',
        action: 'Auto Image ALT SEO Fix',
        message: `Auto-optimized image ALT tags for Google Image Search: "${doc.title}"`,
        metadata: { title: doc.title }
      });
    } catch (logErr) {}

    // 3. Meta WhatsApp Cloud API Auto-Broadcast Trigger (Temporarily Disabled by User Request)
    /*
    try {
      const { sendWhatsappChannelMessage } = require('../../shared/services/whatsappService');
      sendWhatsappChannelMessage(doc).catch(err => {
        console.warn('[WhatsApp Auto-Broadcast] Post-save trigger notice:', err.message);
      });
    } catch (waErr) {}
    */
  }
});

blogPostSchema.post('remove', async function (doc) {
  try {
    const WebStory = mongoose.model('WebStory');
    await WebStory.deleteMany({ post: doc._id });
  } catch (err) {
    console.error('[WebStory Delete] Failed to clean up story on post remove:', err.message);
  }
});

blogPostSchema.post('findOneAndDelete', async function (doc) {
  if (doc) {
    try {
      const WebStory = mongoose.model('WebStory');
      await WebStory.deleteMany({ post: doc._id });
    } catch (err) {
      console.error('[WebStory Delete] Failed to clean up story on post findOneAndDelete:', err.message);
    }
  }
});

blogPostSchema.index({ slug: 1, status: 1 });
blogPostSchema.index({ category: 1, status: 1, publishedAt: -1 });
blogPostSchema.index({ title: 'text', content: 'text', excerpt: 'text' });
blogPostSchema.index({ status: 1, publishedAt: -1, createdAt: -1 });

module.exports = mongoose.model('BlogPost', blogPostSchema);
