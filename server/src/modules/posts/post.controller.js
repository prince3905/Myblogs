const mongoose = require('mongoose');
const Post = require('./post.model');
const BlogPost = Post;
const env = require('../../config/env');
const { makeSlug, normalizeCsvOrArray, calculateReadingTime, toTitleCase } = require('../../shared/utils/post.helpers');
const { processAIOutput } = require('../ai/aiPostProcessor');
const { sanitizeAndDeduplicateTitle } = require('../../shared/utils/titleSanitizer');

function catUrlSlug(category) {
  if (!category) return 'blog';
  return category.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'blog';
}

function postUrl(post) {
  if (!post || !post.slug) return `${env.siteUrl}/india/sarkari-jobs`;
  return `https://www.digitalhomeblog.in/india/sarkari-jobs/${post.slug}`;
}

async function ensureUniqueSlug(baseSlug, currentId = null) {
  let slug = baseSlug;
  let counter = 1;

  while (true) {
    const existing = await BlogPost.findOne({ slug });
    if (!existing || `${existing._id}` === `${currentId}`) {
      return slug;
    }
    slug = `${baseSlug}-${counter}`;
    counter += 1;
  }
}

function mapPayload(body) {
  const title = sanitizeAndDeduplicateTitle(toTitleCase(`${body.title || ''}`));
  const excerpt = `${body.excerpt || ''}`.trim();
  const content = `${body.content || ''}`.trim();
  const category = `${body.category || ''}`.trim();
  const status = body.status === 'published' ? 'published' : 'draft';

  // Strip HTML to get clean introduction text (first 145 chars)
  const plainText = content.replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
  const introText = plainText.slice(0, 145);
  const seoDescription = `${body.seoDescription || body.metaDescription || ''}`.trim() || introText || excerpt;

  return {
    title,
    excerpt,
    content,
    category,
    featuredImage: `${body.featuredImage || ''}`.trim(),
    tags: normalizeCsvOrArray(body.tags),
    status,
    seoTitle: sanitizeAndDeduplicateTitle(`${body.seoTitle || ''}`.trim()) || title,
    seoDescription,
    seoKeywords: normalizeCsvOrArray(body.seoKeywords),
    focusKeyword: `${body.focusKeyword || ''}`.trim(),
    canonicalUrl: `${body.canonicalUrl || ''}`.trim(),
    readingTime: calculateReadingTime(content),
    sponsored: body.sponsored === true || body.sponsored === 'true',
    affiliateDisclosure: body.affiliateDisclosure === true || body.affiliateDisclosure === 'true',
    rating: body.rating ? parseInt(body.rating) : null,
    videoUrl: `${body.videoUrl || ''}`.trim(),
    seoScore: body.seoScore !== undefined ? parseInt(body.seoScore, 10) : undefined
  };
}

function validatePost(data) {
  if (!data.title || !data.excerpt || !data.content || !data.category) {
    return 'Title, excerpt, content and category are required';
  }
  // Minimum Word-Count Guard for Active Jobs & Posts:
  // Do NOT allow empty or thin single-paragraph posts to be published (minimum 250+ words of structured information per job page)
  if (data.status === 'published') {
    const textOnly = (data.content || '').replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
    const wordCount = textOnly ? textOnly.split(' ').length : 0;
    if (wordCount < 250) {
      return `Article content is too thin (${wordCount} words). A minimum of 250+ words of structured information is required to publish.`;
    }
  }
  return null;
}

// Local cache for the homepage feed to avoid database calls on every load
let cachedPostsFeed = null;
let cachedPostsTotal = 0;
let cacheTimestamp = 0;
const CACHE_TTL = 24 * 60 * 60 * 1000; // 24 hours cache duration (invalidated on updates)

let cachedPdfSetting = null;
let cachedPdfSettingTime = 0;
async function getCachedPdfSetting() {
  const now = Date.now();
  if (cachedPdfSetting !== null && (now - cachedPdfSettingTime < 60000)) {
    return cachedPdfSetting;
  }
  try {
    const Settings = require('../settings/settings.model');
    const pdfSetting = await Settings.findOne({ key: 'disablePdfDownload' }).lean();
    cachedPdfSetting = pdfSetting ? pdfSetting.value === true : false;
    cachedPdfSettingTime = now;
    return cachedPdfSetting;
  } catch {
    return false;
  }
}

function invalidateFeedCache() {
  cachedPostsFeed = null;
  cachedPostsTotal = 0;
  cacheTimestamp = 0;
  cachedPdfSetting = null;
  try {
    const serverCacheService = require('../../shared/services/serverCacheService');
    serverCacheService.purgeApiCache();
  } catch {}
}

// Proactively warm up the cache on startup
async function warmUpCache() {
  try {
    const query = { status: 'published' };
    const total = await Post.countDocuments(query);
    const posts = await Post.find({ status: 'published' })
      .sort({ publishedAt: -1, createdAt: -1 })
      .limit(10)
      .select('title slug category featuredImage excerpt views createdAt')
      .lean();
    cachedPostsFeed = posts;
    cachedPostsTotal = total;
    cacheTimestamp = Date.now();
    console.log(`[Cache] Warm-up successful: Cached ${posts.length} posts.`);
  } catch (err) {
    console.error('[Cache] Warm-up failed:', err);
  }
}
setTimeout(warmUpCache, 5000);

function resolveCategoryName(catParam) {
  if (!catParam) return '';
  const slug = catParam.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  const categoryMap = {
    'sarkari-jobs-exams': 'Sarkari Jobs & Exams',
    'sarkari-jobs-and-exams': 'Sarkari Jobs & Exams',
    'sarkari-jobs': 'Sarkari Jobs & Exams',
    'sarkari': 'Sarkari Jobs & Exams',
    'health-wellness': 'Health & Wellness',
    'health-and-wellness': 'Health & Wellness',
    'health': 'Health & Wellness',
    'tech-tutorials': 'Tech & Tutorials',
    'tech-and-tutorials': 'Tech & Tutorials',
    'tech': 'Tech & Tutorials',
    'ai-web-tools': 'AI & Web Tools',
    'ai-and-web-tools': 'AI & Web Tools',
    'ai-tools': 'AI & Web Tools',
    'news-trends': 'News & Trends',
    'news-and-trends': 'News & Trends',
    'news': 'News & Trends',
    'finance-business': 'Finance & Business',
    'finance-and-business': 'Finance & Business',
    'finance': 'Finance & Business',
    'technology': 'Technology'
  };

  return categoryMap[slug] || catParam;
}

async function listPublishedPosts(req, res) {
  try {
    const { search = '', category = '', tags = '', dateFrom = '', dateTo = '', page = 1, limit = 10, sortBy = 'date', order = 'desc' } = req.query;
    const query = { status: 'published' };
  let titleRegexPattern = '';

  if (category) {
    const resolvedCat = resolveCategoryName(category);
    query.$or = [
      { category: resolvedCat },
      { category: category },
      { category: { $regex: new RegExp(`^${resolvedCat.replace(/[-\/\\^$*+?.()|[\]{}]/g, '\\$&')}$`, 'i') } }
    ];
  }

  if (tags) {
    const tagArray = tags.split(',').map(t => t.trim()).filter(Boolean);
    if (tagArray.length) query.tags = { $in: tagArray };
  }

  if (search) {
    const synonymMap = {
      'rrb': ['railway', 'rrc', 'rail'],
      'railway': ['rrb', 'rrc', 'rail'],
      'rail': ['railway', 'rrc', 'rrb'],
      'up': ['uttar pradesh', 'uttarpradesh'],
      'mp': ['madhya pradesh', 'madhyapradesh'],
      'uk': ['uttarakhand', 'uttaranchal'],
      'hp': ['himachal pradesh'],
      'delhi': ['dcb'],
      'dcb': ['delhi', 'cantonment'],
      'mts': ['multi tasking staff', 'multitasking'],
      'deo': ['data entry operator'],
      'je': ['junior engineer'],
      'ae': ['assistant engineer'],
      'si': ['sub inspector'],
      'constable': ['police'],
      'police': ['constable', 'si'],
      'bed': ['b.ed', 'b-ed', 'b ed', 'teacher', 'shikshak'],
      'b.ed': ['bed', 'b-ed', 'b ed', 'teacher', 'shikshak'],
      'teacher': ['shikshak', 'bed', 'b.ed', 'ecce', 'educator'],
      'ecce': ['educator', 'nursery', 'balvatika', 'teacher'],
      'educator': ['ecce', 'nursery', 'teacher'],
      'apprentice': ['app'],
      'app': ['apprentice', 'apply']
    };

    const words = search.trim().split(/[\s,\-\/]+/).filter(Boolean);
    if (words.length > 0) {
      const conditions = words.map(word => {
        const lowerWord = word.toLowerCase();
        const synonyms = synonymMap[lowerWord] || [];
        const searchTerms = [word, ...synonyms];
        const escapedTerms = searchTerms.map(term => term.replace(/[-\/\\^$*+?.()|[\]{}]/g, '\\$&'));
        const regex = new RegExp(escapedTerms.join('|'), 'i');
        
        return {
          $or: [
            { title: { $regex: regex } },
            { content: { $regex: regex } },
            { excerpt: { $regex: regex } },
            { tags: { $regex: regex } }
          ]
        };
      });
      query.$and = conditions;

      const allPatterns = words.map(word => {
        const lowerWord = word.toLowerCase();
        const synonyms = synonymMap[lowerWord] || [];
        const searchTerms = [word, ...synonyms];
        return searchTerms.map(term => term.replace(/[-\/\\^$*+?.()|[\]{}]/g, '\\$&')).join('|');
      });
      titleRegexPattern = allPatterns.map(p => `(${p})`).join('|');
    }
  }

  if (dateFrom || dateTo) {
    const toDate = (value, opts = {}) => {
      if (typeof value !== 'string') return null;
      const trimmed = value.trim();
      if (!trimmed) return null;
      const d = opts.appendT23EndOfDay
        ? new Date(`${trimmed}T23:59:59.999Z`)
        : new Date(trimmed);
      return Number.isNaN(d?.getTime?.()) ? null : d;
    };

    const dateFromParsed = toDate(dateFrom);
    const dateToParsed = toDate(dateTo, { appendT23EndOfDay: true });

    // Real-world behavior: if incoming dates are invalid, ignore the date filter
    // rather than crashing the endpoint.
    if (dateFromParsed || dateToParsed) {
      query.publishedAt = {};
      if (dateFromParsed) query.publishedAt.$gte = dateFromParsed;
      if (dateToParsed) query.publishedAt.$lte = dateToParsed;
    }
  }

  const sortDirection = order === 'asc' ? 1 : -1;
  let sortObj = {};
  if (sortBy === 'title') {
    sortObj.title = sortDirection;
  } else if (sortBy === 'views') {
    sortObj.views = sortDirection;
  } else {
    // Default to date (publishedAt or createdAt)
    sortObj.publishedAt = sortDirection;
    sortObj.createdAt = sortDirection;
  }

  const skip = (parseInt(page) - 1) * parseInt(limit);
  let total;
  let posts;

  const isDefaultHomeFeed = !search && !category && !tags && !dateFrom && !dateTo && parseInt(limit) === 10 && parseInt(page) === 1 && sortBy === 'date' && order === 'desc';

  if (isDefaultHomeFeed) {
    const now = Date.now();
    if (cachedPostsFeed && (now - cacheTimestamp < CACHE_TTL)) {
      posts = cachedPostsFeed;
      total = cachedPostsTotal;
    } else {
      res.setHeader('Cache-Control', 'public, max-age=60, s-maxage=300, stale-while-revalidate=600');
      total = await BlogPost.countDocuments(query);
      posts = await Post.find({ status: 'published' })
        .sort({ publishedAt: -1, createdAt: -1 })
        .limit(10)
        .select('title slug category featuredImage excerpt views createdAt')
        .lean();
      cachedPostsFeed = posts;
      cachedPostsTotal = total;
      cacheTimestamp = now;
    }
  } else {
    if (search && titleRegexPattern) {
      // Use aggregation pipeline to calculate relevance score and sort
      const pipeline = [
        { $match: query },
        {
          $addFields: {
            relevanceScore: {
              $cond: {
                if: { $regexMatch: { input: "$title", regex: titleRegexPattern, options: "i" } },
                then: 10,
                else: 0
              }
            }
          }
        },
        {
          $sort: {
            relevanceScore: -1,
            ...sortObj
          }
        }
      ];

      // Fetch total documents count
      const countRes = await BlogPost.aggregate([
        { $match: query },
        { $count: "count" }
      ]);
      total = countRes[0]?.count || 0;

      // Fetch posts with pagination
      posts = await BlogPost.aggregate([
        ...pipeline,
        { $skip: skip },
        { $limit: parseInt(limit) },
        {
          $project: {
            title: 1,
            slug: 1,
            category: 1,
            featuredImage: 1,
            excerpt: 1,
            views: 1,
            createdAt: 1
          }
        }
      ]);
    } else {
      total = await BlogPost.countDocuments(query);
      if (!search && !category && !tags && !dateFrom && !dateTo && parseInt(limit) === 1000 && parseInt(page) === 1 && sortBy === 'date' && order === 'desc') {
        res.setHeader('Cache-Control', 'public, max-age=60, s-maxage=300, stale-while-revalidate=600');
        posts = await Post.find({ status: 'published' })
          .sort({ publishedAt: -1, createdAt: -1 })
          .limit(1000)
          .select('title slug category featuredImage excerpt views createdAt')
          .lean();
      } else {
        posts = await BlogPost.find(query)
          .sort(sortObj)
          .skip(skip)
          .limit(parseInt(limit))
          .select('title slug category featuredImage excerpt views createdAt')
          .lean();
      }
    }
  }

    return res.json({ posts, total, page: parseInt(page), pages: Math.ceil(total / parseInt(limit)) });
  } catch (err) {
    console.error('[listPublishedPosts] Error:', err.message);
    return res.status(500).json({ posts: [], total: 0, page: 1, pages: 0, error: err.message });
  }
}

async function listAdminPosts(req, res) {
  try {
    const posts = await BlogPost.find()
      .select('title category slug status views createdAt updatedAt seoScore')
      .sort({ updatedAt: -1 })
      .lean();
    return res.json(posts);
  } catch (err) {
    return res.status(500).json({ message: 'Failed to retrieve posts: ' + err.message });
  }
}

async function getPostBySlug(req, res) {
  try {
    const slugParam = req.params.slug ? String(req.params.slug).trim() : '';
    if (!slugParam) {
      return res.status(404).json({ message: 'Post not found' });
    }

    let post = await BlogPost.findOne({ slug: slugParam, status: 'published' }).lean();
    if (!post) {
      // Fallback fuzzy search by prefix or cleaned slug to prevent 404 on modified/legacy links
      const cleanSlug = slugParam.replace(/-(direct-link|step-by-step|apply-now|online-form|\d+).*$/i, '');
      const prefix = slugParam.slice(0, 20);
      const safeClean = cleanSlug.replace(/[-\/\\^$*+?.()|[\]{}]/g, '\\$&');
      const safePrefix = prefix.replace(/[-\/\\^$*+?.()|[\]{}]/g, '\\$&');

      if (safeClean || safePrefix) {
        post = await BlogPost.findOne({
          status: 'published',
          $or: [
            ...(safeClean ? [{ slug: new RegExp(safeClean, 'i') }] : []),
            ...(safePrefix ? [{ slug: new RegExp('^' + safePrefix, 'i') }] : [])
          ]
        }).sort({ publishedAt: -1 }).lean();
      }
    }

    if (!post) {
      return res.status(404).json({ message: 'Post not found' });
    }

    // Expose disablePdfDownload toggle to public post page (using 60s RAM cache to eliminate DB query)
    post.disablePdfDownload = await getCachedPdfSetting();

    // Increment views (fire-and-forget, no await needed for response)
    BlogPost.updateOne({ _id: post._id }, { $inc: { views: 1 } }).catch(() => {});
    post.views = (post.views || 0) + 1;

    const postTags = Array.isArray(post.tags) ? post.tags : [];
    const relatedQueryConditions = [{ category: post.category }];
    if (postTags.length > 0) {
      relatedQueryConditions.push({ tags: { $in: postTags } });
    }

    const relatedPosts = await BlogPost.find({
      _id: { $ne: post._id },
      status: 'published',
      $or: relatedQueryConditions
    })
      .sort({ publishedAt: -1 })
      .limit(3)
      .select('title slug category featuredImage readingTime publishedAt')
      .lean();

    // Geo-translate for non-Indian visitors
    if (req.needsTranslation) {
      try {
        const { translatePost } = require('../../shared/middleware/geoTranslate');
        const [translatedPost, translatedRelated] = await Promise.all([
          translatePost(post, req),
          Promise.all(relatedPosts.map(rp => translatePost(rp, req)))
        ]);
        return res.json({ post: translatedPost, relatedPosts: translatedRelated });
      } catch (transErr) {
        console.error('[GeoTranslate] Translation failed, returning original:', transErr.message);
      }
    }

    return res.json({ post, relatedPosts });
  } catch (err) {
    console.error('[getPostBySlug] Error:', err.message);
    return res.status(404).json({ message: 'Post not found' });
  }
}

async function getAdminPostById(req, res, next) {
  try {
    const post = await BlogPost.findById(req.params.id);
    if (!post) {
      return res.status(404).json({ message: 'Post not found' });
    }
    return res.json(post);
  } catch (err) {
    if (err.name === 'CastError') {
      return res.status(400).json({ message: 'Invalid Post ID format' });
    }
    next(err);
  }
}

async function createPost(req, res, next) {
  try {
    const payload = mapPayload(req.body);
    const validationError = validatePost(payload);
    if (validationError) {
      return res.status(400).json({ message: validationError });
    }

    // Fix all red SEO checklist issues before saving to draft
    const processed = await processAIOutput({
      title: payload.title,
      content: payload.content,
      keywords: payload.tags || [],
      category: payload.category,
      length: 'long',
      seoTitle: payload.seoTitle,
      seoDescription: payload.seoDescription,
    });
    payload.title = processed.title;
    payload.content = processed.content;
    payload.tags = processed.tags;
    payload.seoTitle = processed.seoTitle;
    payload.seoDescription = processed.seoDescription;

    const baseSlug = makeSlug(processed.slug || req.body.slug || payload.title);
    payload.slug = await ensureUniqueSlug(baseSlug);
    payload.publishedAt = payload.status === 'published' ? new Date() : null;
    payload.canonicalUrl = payload.canonicalUrl || postUrl(payload);

    const post = await BlogPost.create(payload);
    invalidateFeedCache();

    if (post.status === 'published') {
      const { notifyUrl } = require('../../shared/utils/google-indexing');
      notifyUrl(postUrl(post), 'URL_UPDATED').catch(() => {});

      const { sendTelegramMessage } = require('../../shared/services/telegramService');
      sendTelegramMessage(post).catch(() => {});

      const { sendWhatsappChannelMessage } = require('../../shared/services/whatsappService');
      sendWhatsappChannelMessage(post).catch(() => {});
    }

    return res.status(201).json(post);
  } catch (err) {
    if (err.name === 'ValidationError') {
      const messages = Object.values(err.errors).map(e => e.message).join(', ');
      return res.status(400).json({ message: messages });
    }
    next(err);
  }
}

async function updatePost(req, res, next) {
  try {
    const existing = await BlogPost.findById(req.params.id);
    if (!existing) {
      return res.status(404).json({ message: 'Post not found' });
    }

    const payload = mapPayload(req.body);
    const validationError = validatePost(payload);
    if (validationError) {
      return res.status(400).json({ message: validationError });
    }

    // Fix all red SEO checklist issues before saving to draft
    const processed = await processAIOutput({
      title: payload.title,
      content: payload.content,
      keywords: payload.tags || [],
      category: payload.category,
      length: 'long',
      seoTitle: payload.seoTitle,
      seoDescription: payload.seoDescription,
    });
    payload.title = processed.title;
    payload.content = processed.content;
    payload.tags = processed.tags;
    payload.seoTitle = processed.seoTitle;
    payload.seoDescription = processed.seoDescription;

    // Immutable Slugs Safeguard: If post is already published, freeze its slug permanently to prevent 301 redirect chains & broken URLs
    if (existing.status === 'published' && existing.slug) {
      payload.slug = existing.slug;
    } else {
      const baseSlug = makeSlug(processed.slug || req.body.slug || payload.title);
      payload.slug = await ensureUniqueSlug(baseSlug, existing._id);
    }
    payload.publishedAt = payload.status === 'published'
      ? existing.publishedAt || new Date()
      : null;
    payload.canonicalUrl = existing.canonicalUrl || postUrl(payload);

    const oldUrl = postUrl(existing);
    const oldStatus = existing.status;

    Object.assign(existing, payload);
    await existing.save();
    invalidateFeedCache();

    if (existing.status === 'published' && existing.isIndexable !== false && existing.isGlobal !== true) {
      const { dispatchSeoIndexing } = require('../seo/seoAutomation.hook');
      const { notifyUrl } = require('../../shared/utils/google-indexing');
      dispatchSeoIndexing(existing, postUrl(existing)).catch(() => {});

      if (oldStatus === 'published' && oldUrl !== postUrl(existing)) {
        notifyUrl(oldUrl, 'URL_DELETED').catch(() => {});
      }

      // Share to Telegram & WhatsApp if status just changed to published
      if (oldStatus !== 'published') {
        const { sendTelegramMessage } = require('../../shared/services/telegramMessageService');
        sendTelegramMessage(existing).catch(() => {});

        const { sendWhatsappChannelMessage } = require('../../shared/services/whatsappService');
        sendWhatsappChannelMessage(existing).catch(() => {});

        const { sendPushNotification } = require('../../shared/services/pushNotificationService');
        sendPushNotification(existing).catch(() => {});
      }
    } else if (oldStatus === 'published' && existing.status !== 'published') {
      const { notifyUrl } = require('../../shared/utils/google-indexing');
      notifyUrl(oldUrl, 'URL_DELETED').catch(() => {});
    }

    return res.json(existing);
  } catch (err) {
    if (err.name === 'ValidationError') {
      const messages = Object.values(err.errors).map(e => e.message).join(', ');
      return res.status(400).json({ message: messages });
    }
    if (err.name === 'CastError') {
      return res.status(400).json({ message: 'Invalid Post ID format' });
    }
    next(err);
  }
}

async function deletePost(req, res, next) {
  try {
    const post = await BlogPost.findByIdAndDelete(req.params.id);
    if (!post) {
      return res.status(404).json({ message: 'Post not found' });
    }
    invalidateFeedCache();

    if (post.status === 'published') {
      const { notifyUrl } = require('../../shared/utils/google-indexing');
      notifyUrl(postUrl(post), 'URL_DELETED').catch(() => {});
    }

    return res.json({ success: true });
  } catch (err) {
    if (err.name === 'CastError') {
      return res.status(400).json({ message: 'Invalid Post ID format' });
    }
    next(err);
  }
}

async function listCategories(req, res) {
  try {
    const categories = await BlogPost.distinct('category', { status: 'published' });
    return res.json(categories.filter(Boolean).sort((a, b) => a.localeCompare(b)));
  } catch (err) {
    console.error('[listCategories] Error:', err.message);
    return res.status(500).json([]);
  }
}

async function siteMeta(req, res) {
  return res.json({
    siteName: 'Digital Home',
    siteUrl: env.siteUrl,
    description: 'Your Daily Dose of Information & Insights — Sarkari Jobs, Health, Tech, AI Tools, News & Finance.'
  });
}

// Strict validator to ensure only 200 OK canonical public URLs enter sitemap.xml
function isValidSitemapUrl(urlStr) {
  if (!urlStr || typeof urlStr !== 'string') return false;
  const u = urlStr.trim();
  // Must be an absolute canonical URL on digitalhomeblog.in
  if (!u.startsWith('https://www.digitalhomeblog.in')) return false;

  // Filter out any query params (?search=, ?alert=, etc.) or hashes
  if (u.includes('?') || u.includes('&') || u.includes('#')) return false;

  // Filter out any admin or api paths
  if (u.includes('/admin') || u.includes('/api/')) return false;

  // Filter out tag paths (/tags/*, /tag/*)
  if (u.includes('/tags') || u.includes('/tag/')) return false;

  // Filter out search, archive, test, or non-content utility routes
  if (u.includes('/search') || u.includes('/test') || u.includes('/archive')) return false;

  // Filter out unencoded/malformed spaces, %20, wildcard characters
  if (u.includes(' ') || u.includes('%20') || u.includes('*')) return false;

  return true;
}

const SITEMAP_CACHE_TTL_MS = 5 * 60 * 1000;
let cachedMainSitemap = { xml: '', expiresAt: 0 };
let cachedWebStoriesSitemap = { xml: '', expiresAt: 0 };

function formatSitemapEntry(loc, lastmod, changefreq = 'daily', priority = '0.8', seenUrls = null) {
  if (!isValidSitemapUrl(loc)) return '';
  if (seenUrls) {
    if (seenUrls.has(loc)) return '';
    seenUrls.add(loc);
  }
  return `<url><loc>${loc}</loc><lastmod>${lastmod}</lastmod><changefreq>${changefreq}</changefreq><priority>${priority}</priority></url>`;
}

async function sitemap(req, res) {
  try {
    // Serve cached sitemap within 5 minutes so Googlebot never hits timeouts
    res.setHeader('Cache-Control', 'public, max-age=300, stale-while-revalidate=600');
    if (cachedMainSitemap.xml && Date.now() < cachedMainSitemap.expiresAt) {
      res.type('application/xml');
      return res.send(cachedMainSitemap.xml);
    }

    const seenUrls = new Set();
    const { normalizeCanonicalUrl } = require('../../shared/utils/urlUtils');
    const homeMod = new Date().toISOString();

    // 1. Strictly INDEXABLE static pages & International Country Hubs for all active nations
    const baseStaticPages = [
      '/india/sarkari-jobs',
      '/about', '/contact', '/privacy', '/terms',
      '/global-jobs', '/global-news'
    ];

    let countryHubs = ['IN', 'US', 'AE', 'GB', 'CA', 'AU', 'SA', 'DE'];
    const isDbConnected = mongoose.connection && mongoose.connection.readyState === 1;

    if (isDbConnected) {
      try {
        const GlobalJob = require('../globalJobs/globalJob.model');
        const activeCountryCodes = await GlobalJob.distinct('countryCode');
        if (activeCountryCodes && activeCountryCodes.length > 0) {
          countryHubs = Array.from(new Set([...countryHubs, ...activeCountryCodes]));
        }
      } catch (cErr) {}
    }

    const staticPages = [
      ...baseStaticPages.map(p => {
        const priority = p.includes('sarkari') || p.includes('global-jobs') ? '0.9' : '0.8';
        return formatSitemapEntry(normalizeCanonicalUrl(p), homeMod, 'daily', priority, seenUrls);
      }),
      ...countryHubs.map(c => formatSitemapEntry(normalizeCanonicalUrl(`/global-jobs/${c}`), homeMod, 'daily', '0.9', seenUrls))
    ].join('');

    let urls = '';
    let categoryUrls = '';
    let storyUrls = '';
    let liveAlertUrls = '';
    let caUrls = '';
    let globalJobUrls = '';

    if (isDbConnected) {
      // 2. Published Sarkari Job articles
      // 2. Published Sarkari Job articles (Priority Tier Sorted)
      const priorityWeightMap = { URGENT: 3, NORMAL: 2, LOW: 1 };
      const priorityTagMap = { URGENT: '1.0', NORMAL: '0.8', LOW: '0.5' };
      const { calculateIndexingPriority } = require('../seo/seoAutomation.hook');

      try {
        const posts = await BlogPost.find({ 
          status: 'published',
          isIndexable: { $ne: false },
          isGlobal: { $ne: true },
          category: { $regex: /job|sarkari|exam|result|recruitment/i },
          slug: { $exists: true, $type: 'string', $ne: '' }
        })
          .select('title canonicalUrl category slug updatedAt publishedAt createdAt indexingPriority')
          .lean();

        posts.sort((a, b) => {
          const prioA = a.indexingPriority || calculateIndexingPriority(a.title, '', a.category);
          const prioB = b.indexingPriority || calculateIndexingPriority(b.title, '', b.category);
          const weightA = priorityWeightMap[prioA] || 2;
          const weightB = priorityWeightMap[prioB] || 2;
          if (weightB !== weightA) return weightB - weightA;

          const dateA = new Date(a.updatedAt || a.publishedAt || a.createdAt || 0).getTime();
          const dateB = new Date(b.updatedAt || b.publishedAt || b.createdAt || 0).getTime();
          return dateB - dateA;
        });

        urls = posts
          .filter(p => p.slug && p.category)
          .map((post) => {
            const prio = post.indexingPriority || calculateIndexingPriority(post.title, '', post.category);
            const priorityTag = priorityTagMap[prio] || '0.8';
            const canonical = normalizeCanonicalUrl(post.canonicalUrl || postUrl(post));
            const lastmod = post.updatedAt ? new Date(post.updatedAt).toISOString() : (post.publishedAt ? new Date(post.publishedAt).toISOString() : new Date().toISOString());
            return formatSitemapEntry(canonical, lastmod, 'weekly', priorityTag, seenUrls);
          })
          .join('');
      } catch (postErr) {
        console.warn('[Sitemap] Failed to query posts:', postErr.message);
      }

      // 3. Category Hubs (only job-related, no tags)
      try {
        const categories = await BlogPost.distinct('category', { 
          status: 'published',
          category: { $regex: /job|sarkari|exam|result|recruitment/i }
        });
        categoryUrls = categories
          .filter(Boolean)
          .map((cat) => {
            return formatSitemapEntry(normalizeCanonicalUrl(`/category/${catUrlSlug(cat)}`), homeMod, 'daily', '0.7', seenUrls);
          })
          .join('');
      } catch (catErr) {
        console.warn('[Sitemap] Failed to query categories:', catErr.message);
      }

      // 4. Published Web Stories
      try {
        const WebStory = mongoose.model('WebStory');
        const stories = await WebStory.find({ 
          status: 'published',
          slug: { $exists: true, $type: 'string', $ne: '' }
        })
          .select('slug updatedAt')
          .sort({ updatedAt: -1 })
          .lean();
        storyUrls = stories
          .filter(s => s.slug)
          .map((story) => {
            const lastmod = story.updatedAt ? new Date(story.updatedAt).toISOString() : new Date().toISOString();
            return formatSitemapEntry(normalizeCanonicalUrl(`/web-stories/${story.slug}`), lastmod, 'weekly', '0.8', seenUrls);
          })
          .join('');
      } catch (storyErr) {
        console.warn('[Sitemap] Failed to append Web Stories:', storyErr.message);
      }

      // 5. Active Indian Sarkari Live Alerts (Tier 1 URGENT at top with 1.0, Tier 2 with 0.8, Tier 3 with 0.5)
      try {
        const LiveAlert = require('../liveAlerts/liveAlert.model');
        const { sanitizeJobSlug } = require('../../shared/utils/jobSeoOptimizer');
        const liveAlerts = await LiveAlert.find({ 
          status: { $in: ['active', 'published'] },
          isIndexable: { $ne: false },
          isGlobal: { $ne: true },
          title: { $exists: true, $ne: '' }
        })
          .select('_id slug title boardName category state updatedAt parsedPostDate createdAt indexingPriority')
          .sort({ parsedPostDate: -1, createdAt: -1 })
          .limit(1500)
          .lean();

        liveAlerts.sort((a, b) => {
          const prioA = a.indexingPriority || calculateIndexingPriority(a.title, a.boardName, a.category);
          const prioB = b.indexingPriority || calculateIndexingPriority(b.title, b.boardName, b.category);
          const weightA = priorityWeightMap[prioA] || 2;
          const weightB = priorityWeightMap[prioB] || 2;
          if (weightB !== weightA) return weightB - weightA;

          const dateA = new Date(a.updatedAt || a.parsedPostDate || a.createdAt || 0).getTime();
          const dateB = new Date(b.updatedAt || b.parsedPostDate || b.createdAt || 0).getTime();
          return dateB - dateA;
        });

        liveAlertUrls = liveAlerts
          .slice(0, 1000)
          .map((a) => {
            const cleanSlug = a.slug || sanitizeJobSlug(a.title, a.boardName, a._id ? a._id.toString() : '');
            // Strictly exclude raw 24-character hexadecimal MongoDB ObjectIds from sitemap.xml
            if (!cleanSlug || /^[0-9a-fA-F]{24}$/.test(cleanSlug)) return '';
            const prio = a.indexingPriority || calculateIndexingPriority(a.title, a.boardName, a.category);
            const priorityTag = priorityTagMap[prio] || '0.8';
            const lastmod = a.updatedAt ? new Date(a.updatedAt).toISOString() : (a.parsedPostDate ? new Date(a.parsedPostDate).toISOString() : new Date(a.createdAt).toISOString());
            return formatSitemapEntry(`https://www.digitalhomeblog.in/india/sarkari-jobs/${cleanSlug}`, lastmod, 'daily', priorityTag, seenUrls);
          })
          .filter(Boolean)
          .join('');
      } catch (alertErr) {
        console.warn('[Sitemap] Failed to append Live Alerts:', alertErr.message);
      }

      // 6. Published Daily Current Affairs (Strictly recent indexable items within last 7 days)
      try {
        const CurrentAffairs = require('../currentAffairs/currentAffairs.model');
        const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;
        const sevenDaysAgo = new Date(Date.now() - SEVEN_DAYS_MS);
        const caPosts = await CurrentAffairs.find({
          status: 'published',
          slug: { $exists: true, $type: 'string', $ne: '' },
          $or: [
            { publishDate: { $gte: sevenDaysAgo } },
            { createdAt: { $gte: sevenDaysAgo } }
          ]
        })
          .select('slug publishDate updatedAt')
          .sort({ publishDate: -1 })
          .limit(100)
          .lean();

        caUrls = formatSitemapEntry('https://www.digitalhomeblog.in/current-affairs', homeMod, 'daily', '0.95', seenUrls);
        caUrls += caPosts
          .filter(c => c.slug && !/^[0-9a-fA-F]{24}$/.test(c.slug))
          .map((ca) => {
            const lastmod = ca.updatedAt ? new Date(ca.updatedAt).toISOString() : (ca.publishDate ? new Date(ca.publishDate).toISOString() : new Date().toISOString());
            return formatSitemapEntry(normalizeCanonicalUrl(`/current-affairs/${ca.slug}`), lastmod, 'daily', '0.9', seenUrls);
          })
          .join('');
      } catch (caErr) {
        console.warn('[Sitemap] Failed to append Current Affairs:', caErr.message);
      }

      // 7. Verified Global Government Vacancies (Strictly filter out non-indexable/global jobs)
      try {
        const GlobalJob = require('../globalJobs/globalJob.model');
        const now = new Date();
        const globalJobs = await GlobalJob.find({
          isIndexable: true,
          isGlobal: false,
          $or: [
            { applicationDeadline: { $exists: false } },
            { applicationDeadline: { $gte: now } }
          ]
        })
          .select('officialReferenceId createdAt updatedAt')
          .sort({ createdAt: -1 })
          .limit(350)
          .lean();

        globalJobUrls = globalJobs
          .map((j) => {
            const ref = j.officialReferenceId || j._id;
            const lastmod = j.updatedAt ? new Date(j.updatedAt).toISOString() : new Date(j.createdAt).toISOString();
            return formatSitemapEntry(`https://www.digitalhomeblog.in/global-jobs/view/${encodeURIComponent(ref)}`, lastmod, 'weekly', '0.9', seenUrls);
          })
          .join('');
      } catch (jobErr) {
        console.warn('[Sitemap] Failed to append Global Jobs:', jobErr.message);
      }
    }

    const homeEntry = formatSitemapEntry('https://www.digitalhomeblog.in', homeMod, 'hourly', '1.0', seenUrls);
    const blogEntry = formatSitemapEntry('https://www.digitalhomeblog.in/blog', homeMod, 'daily', '0.9', seenUrls);

    const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${homeEntry}${blogEntry}${staticPages}${categoryUrls}${urls}${liveAlertUrls}${caUrls}${storyUrls}${globalJobUrls}</urlset>`;
    if (isDbConnected) {
      cachedMainSitemap = { xml, expiresAt: Date.now() + SITEMAP_CACHE_TTL_MS };
    }
    res.type('application/xml');
    return res.send(xml);
  } catch (err) {
    console.error('[Sitemap] Failed to generate XML:', err.message);
    res.type('application/xml');
    return res.send(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>https://www.digitalhomeblog.in</loc><priority>1.0</priority></url></urlset>`);
  }
}

function robots(req, res) {
  res.type('text/plain');
  return res.send(`User-agent: *
Allow: /
Allow: /india/sarkari-jobs/
Allow: /india/sarkari-jobs/*
Allow: /web-stories/
Allow: /web-stories/*
Allow: /blog/
Allow: /blog/*

# Strictly Disallow All Admin, Auth, API & System Pages
Disallow: /admin
Disallow: /admin/
Disallow: /admin/*
Disallow: /api/
Disallow: /api/*
Disallow: /login
Disallow: /logout
Disallow: /auth/
Disallow: /temp/

# Strictly Block Dynamic Query Strings (Filter, Sort, Search, Session garbage)
Disallow: /*?*
Disallow: /*?page=*
Disallow: /*?filter=*
Disallow: /*?sort=*
Disallow: /*?search=*

# Dedicated Sitemaps
Sitemap: https://www.digitalhomeblog.in/sitemap.xml
Sitemap: https://www.digitalhomeblog.in/web-stories-sitemap.xml
`);
}

async function webStoriesSitemap(req, res) {
  try {
    res.setHeader('Cache-Control', 'public, max-age=300, stale-while-revalidate=600');
    if (cachedWebStoriesSitemap.xml && Date.now() < cachedWebStoriesSitemap.expiresAt) {
      res.type('application/xml');
      return res.send(cachedWebStoriesSitemap.xml);
    }

    let storyUrls = '';
    const seenStories = new Set();
    const WebStory = mongoose.models.WebStory || mongoose.model('WebStory');
    const stories = await WebStory.find({
      status: 'published',
      slug: { $exists: true, $type: 'string', $ne: '' }
    })
      .select('slug updatedAt createdAt')
      .sort({ updatedAt: -1, createdAt: -1 })
      .lean();

    storyUrls = stories
      .filter(s => s.slug && typeof s.slug === 'string' && s.slug.trim())
      .map(story => {
        const cleanSlug = story.slug.trim();
        if (seenStories.has(cleanSlug)) return '';
        seenStories.add(cleanSlug);
        const lastmod = story.updatedAt
          ? new Date(story.updatedAt).toISOString()
          : (story.createdAt ? new Date(story.createdAt).toISOString() : new Date().toISOString());
        return `<url><loc>https://www.digitalhomeblog.in/web-stories/${cleanSlug}</loc><lastmod>${lastmod}</lastmod><changefreq>daily</changefreq><priority>0.9</priority></url>`;
      })
      .filter(Boolean)
      .join('');

    const xml = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${storyUrls}</urlset>`;
    cachedWebStoriesSitemap = { xml, expiresAt: Date.now() + SITEMAP_CACHE_TTL_MS };
    res.type('application/xml');
    return res.send(xml);
  } catch (err) {
    console.error('[WebStories Sitemap] Failed to generate XML:', err.message);
    res.type('application/xml');
    return res.send(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"></urlset>`);
  }
}

async function rssFeed(req, res) {
  try {
    const posts = await BlogPost.find({ status: 'published' }).sort({ publishedAt: -1 }).limit(20);
    const items = posts.map(p => `
      <item>
        <title>${p.title}</title>
        <link>${postUrl(p)}</link>
        <pubDate>${new Date(p.publishedAt || p.createdAt).toUTCString()}</pubDate>
        <description>${p.excerpt}</description>
        <guid>${postUrl(p)}</guid>
      </item>
    `).join('');

    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
  <channel>
    <title>Digital Home</title>
    <link>${env.siteUrl}</link>
    <description>Your Daily Dose of Information & Insights — Technology, Finance, Career, Tutorials, and Trends.</description>
    ${items}
  </channel>
</rss>`;

    res.type('application/xml');
    return res.send(xml);
  } catch (err) {
    console.error('[RSS] Failed to generate RSS feed:', err.message);
    res.type('application/xml');
    return res.send(`<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>Digital Home</title><link>${env.siteUrl}</link></channel></rss>`);
  }
}

async function searchPosts(req, res, next) {
  try {
    const { q = '', page = 1, limit = 10 } = req.query;
    const trimmed = q.trim();
    if (!trimmed) {
      return res.json({ posts: [], total: 0, page: 1, pages: 0 });
    }

    const synonymMap = {
      'rrb': ['railway', 'rrc', 'rail'],
      'railway': ['rrb', 'rrc', 'rail'],
      'rail': ['railway', 'rrb', 'rrc'],
      'up': ['uttar pradesh', 'uttarpradesh'],
      'mp': ['madhya pradesh', 'madhyapradesh'],
      'uk': ['uttarakhand', 'uttaranchal'],
      'hp': ['himachal pradesh'],
      'delhi': ['dcb'],
      'dcb': ['delhi', 'cantonment'],
      'mts': ['multi tasking staff', 'multitasking'],
      'deo': ['data entry operator'],
      'je': ['junior engineer'],
      'ae': ['assistant engineer'],
      'si': ['sub inspector'],
      'constable': ['police'],
      'police': ['constable', 'si'],
      'bed': ['b.ed', 'b-ed', 'b ed', 'teacher', 'shikshak'],
      'b.ed': ['bed', 'b-ed', 'b ed', 'teacher', 'shikshak'],
      'teacher': ['shikshak', 'bed', 'b.ed', 'ecce', 'educator'],
      'ecce': ['educator', 'nursery', 'balvatika', 'teacher'],
      'educator': ['ecce', 'nursery', 'teacher'],
      'apprentice': ['app'],
      'app': ['apprentice', 'apply']
    };

    const words = trimmed.split(/[\s,\-\/]+/).filter(Boolean);
    let query = { status: 'published' };
    let titleRegexPattern = '';

    if (words.length > 0) {
      const conditions = words.map(word => {
        const lowerWord = word.toLowerCase();
        const synonyms = synonymMap[lowerWord] || [];
        const searchTerms = [word, ...synonyms];
        const escapedTerms = searchTerms.map(term => term.replace(/[-\/\\^$*+?.()|[\]{}]/g, '\\$&'));
        const regex = new RegExp(escapedTerms.join('|'), 'i');
        
        return {
          $or: [
            { title: { $regex: regex } },
            { content: { $regex: regex } },
            { excerpt: { $regex: regex } },
            { tags: { $regex: regex } }
          ]
        };
      });
      query.$and = conditions;

      const allPatterns = words.map(word => {
        const lowerWord = word.toLowerCase();
        const synonyms = synonymMap[lowerWord] || [];
        const searchTerms = [word, ...synonyms];
        return searchTerms.map(term => term.replace(/[-\/\\^$*+?.()|[\]{}]/g, '\\$&')).join('|');
      });
      titleRegexPattern = allPatterns.map(p => `(${p})`).join('|');
    }

    const skip = (parseInt(page) - 1) * parseInt(limit);
    const limitInt = parseInt(limit);

    let posts = [];
    let total = 0;

    if (titleRegexPattern) {
      const countRes = await BlogPost.aggregate([
        { $match: query },
        { $count: "count" }
      ]);
      total = countRes[0]?.count || 0;

      posts = await BlogPost.aggregate([
        { $match: query },
        {
          $addFields: {
            relevanceScore: {
              $cond: {
                if: { $regexMatch: { input: "$title", regex: titleRegexPattern, options: "i" } },
                then: 10,
                else: 0
              }
            }
          }
        },
        { $sort: { relevanceScore: -1, createdAt: -1 } },
        { $skip: skip },
        { $limit: limitInt },
        {
          $project: {
            title: 1,
            slug: 1,
            category: 1,
            featuredImage: 1,
            excerpt: 1,
            views: 1,
            createdAt: 1
          }
        }
      ]);
    }

    res.json({ posts, total, page: parseInt(page), pages: Math.ceil(total / limitInt) });
  } catch (err) {
    next(err);
  }
}

async function likePost(req, res, next) {
  try {
    const post = await BlogPost.findOne({ slug: req.params.slug, status: 'published' });
    if (!post) return res.status(404).json({ message: 'Post not found' });
    
    const { liked } = req.body;
    if (liked === true) {
      post.likes = (post.likes || 0) + 1;
    } else if (liked === false) {
      post.likes = Math.max(0, (post.likes || 0) - 1);
    } else {
      post.likes = (post.likes || 0) + 1;
    }
    await post.save();
    res.json({ success: true, likes: post.likes });
  } catch (err) {
    next(err);
  }
}

async function getHomepageData() {
  const now = Date.now();
  if (cachedPostsFeed && (now - cacheTimestamp < CACHE_TTL)) {
    return { posts: cachedPostsFeed, total: cachedPostsTotal, page: 1, pages: Math.ceil(cachedPostsTotal / 10) };
  }
  const mongoose = require('mongoose');
  if (!mongoose.connection || mongoose.connection.readyState !== 1) {
    return null;
  }
  try {
    const query = { status: 'published' };
    const total = await Post.countDocuments(query);
    const posts = await Post.find({ status: 'published' })
      .sort({ publishedAt: -1, createdAt: -1 })
      .limit(10)
      .select('title slug category featuredImage excerpt views createdAt')
      .lean();
    cachedPostsFeed = posts;
    cachedPostsTotal = total;
    cacheTimestamp = now;
    return { posts, total, page: 1, pages: Math.ceil(total / 10) };
  } catch (err) {
    console.error('[Cache] getHomepageData fetch failed:', err);
    return null;
  }
}

async function pingPostIndexing(req, res) {
  try {
    const post = await BlogPost.findById(req.params.id);
    if (!post) {
      return res.status(404).json({ success: false, message: 'Post not found' });
    }

    if (post.status !== 'published') {
      return res.status(400).json({ success: false, message: 'Post must be published to notify Google Indexing API.' });
    }

    const { notifyUrl } = require('../../shared/utils/google-indexing');
    const result = await notifyUrl(postUrl(post), 'URL_UPDATED');

    if (result && result.success) {
      return res.json({ success: true, message: 'Google Indexing request sent successfully!', data: result.data });
    } else {
      return res.status(500).json({ success: false, message: result?.message || 'Google Indexing ping failed.', error: result?.error });
    }
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
}

async function sharePostToTelegram(req, res) {
  try {
    const post = await BlogPost.findById(req.params.id);
    if (!post) {
      return res.status(404).json({ success: false, message: 'Post not found' });
    }

    if (post.status !== 'published') {
      return res.status(400).json({ success: false, message: 'Post must be published to share to Telegram.' });
    }

    const { sendTelegramMessage } = require('../../shared/services/telegramService');
    const result = await sendTelegramMessage(post);

    if (result && result.success) {
      return res.json({ success: true, message: 'Successfully shared post to Telegram!', data: result.data });
    } else {
      return res.status(500).json({ success: false, message: result?.message || 'Telegram sharing failed.', error: result?.error });
    }
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
}

async function sharePostToWhatsapp(req, res) {
  try {
    const post = await BlogPost.findById(req.params.id);
    if (!post) {
      return res.status(404).json({ success: false, message: 'Post not found' });
    }

    if (post.status !== 'published') {
      return res.status(400).json({ success: false, message: 'Post must be published to share to WhatsApp.' });
    }

    const { sendWhatsappChannelMessage } = require('../../shared/services/whatsappService');
    const result = await sendWhatsappChannelMessage(post);

    if (!result.success) {
      return res.status(400).json({
        success: false,
        message: result.error || 'WhatsApp sharing failed.',
        shareUrl: result.shareUrl
      });
    }

    return res.json({
      success: true,
      message: result.metaMessageId ? '✅ Meta WhatsApp Cloud API pe instant post ho gaya!' : 'WhatsApp Broadcast Sent!',
      metaMessageId: result.metaMessageId,
      shareUrl: result.shareUrl,
      formattedText: result.formattedText
    });
  } catch (err) {
    res.status(500).json({ success: false, message: err.message });
  }
}

async function optimizePostSEO(req, res) {
  try {
    const post = await BlogPost.findById(req.params.id);
    if (!post) {
      return res.status(404).json({ success: false, message: 'Post not found' });
    }

    const catSlug = (post.category || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '') || 'general';
    const pagePath = `/blog/${catSlug}/${post.slug}`;

    // Get search queries from GSC
    const { getTopQueriesForPage } = require('../../shared/services/gscService');
    let queries = [];
    try {
      queries = await getTopQueriesForPage(pagePath);
    } catch (gscErr) {
      console.warn('[Post Controller] Failed to fetch queries from GSC:', gscErr.message);
    }

    // Fallback search terms
    const cleanTitle = post.title.replace(/([a-zA-Z])(\d{4})\b/g, '$1 $2').replace(/\b\w/g, c => c.toUpperCase());
    const fallbackKeywords = [
      cleanTitle,
      ...(post.seoKeywords || []),
      ...(post.tags || [])
    ].filter(Boolean);

    const keywords = queries.length > 0 ? queries : fallbackKeywords;

    const prompt = `You are a professional SEO copywriter and CTR (Click-Through Rate) optimization expert.
Analyze this job post details and optimize the SEO Title and Meta Description (SEO Description) to maximize search clicks.

Current Title: "${post.title}"
Category: "${post.category}"
Page Search Queries/Keywords: [${keywords.slice(0, 15).join(', ')}]

OPTIMIZATION REQUIREMENTS:
1. Suggest a high-CTR click-magnet Title (SEO Title):
   - You MUST include a highly converting click-magnet hook at the end, such as "(Direct Link) - Step-by-Step Apply Now" or "(Direct Link) - Apply Online Now" or "(Direct Apply) - No Exam, Direct Selection!".
   - Keep the length strictly under 65 characters so it doesn't get truncated in Google Search results.
2. Suggest an engaging Meta Description (SEO Description) hook:
   - Use action-oriented keywords. Start with the core topic/job name.
   - Keep it strictly between 110 and 150 characters.

Return ONLY a valid JSON object matching this structure:
{
  "optimizedTitle": "optimized title here",
  "optimizedDescription": "meta description here"
}
Do NOT include any extra words, formatting, markdown markers, or quotes. Output ONLY the JSON block.`;

    const { callAiJson } = require('./webstory.service');
    const result = await callAiJson(prompt);

    if (!result || !result.optimizedTitle || !result.optimizedDescription) {
      throw new Error('AI failed to generate both optimized title and description.');
    }

    return res.json({
      success: true,
      optimizedTitle: result.optimizedTitle.trim(),
      optimizedDescription: result.optimizedDescription.trim(),
      focusKeyword: queries[0] || (keywords.length > 0 ? keywords[0] : ''),
      queriesUsed: queries.length > 0,
      keywords: keywords.slice(0, 10)
    });

  } catch (err) {
    console.error('[Post Controller] SEO auto-optimization failed:', err.message);
    return res.status(500).json({ success: false, message: err.message });
  }
}

async function boostPostWithGSC(req, res) {
  try {
    const post = await BlogPost.findById(req.params.id);
    if (!post) {
      return res.status(404).json({ success: false, message: 'Post not found' });
    }

    if (req.body && typeof req.body === 'object') {
      if (req.body.title) post.title = req.body.title;
      if (req.body.content) post.content = req.body.content;
      if (req.body.focusKeyword) post.focusKeyword = req.body.focusKeyword;
      if (req.body.category) post.category = req.body.category;
      if (req.body.slug) post.slug = req.body.slug;
      if (req.body.seoTitle) post.seoTitle = req.body.seoTitle;
      if (req.body.seoDescription) post.seoDescription = req.body.seoDescription;
    }

    const catSlug = (post.category || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '') || 'general';
    const pagePath = `/blog/${catSlug}/${post.slug}`;

    const { getTopQueriesForPage, getDetailedQueriesForPage } = require('../../shared/services/gscService');
    let queries = [];
    let detailedQueries = [];
    try {
      detailedQueries = await getDetailedQueriesForPage(pagePath);
      queries = detailedQueries.map(d => d.query);
    } catch (gscErr) {
      console.warn('[Post Controller] GSC fetch warning:', gscErr.message);
    }

    // Fallback if no GSC queries yet (e.g. fresh post)
    if (queries.length === 0) {
      const shortCleanTitle = (post.title || '').split(/[-:|(]/)[0].trim();
      queries = [shortCleanTitle, ...(post.tags || [])];
    }

    const { processAIOutput, enrichWithGscQueries } = require('../ai/aiPostProcessor');

    // Step 1: Enrich content naturally with GSC queries
    let enrichedContent = enrichWithGscQueries(post.content, post.title, queries);

    // Step 2: Run processAIOutput to ensure 100/100 SEO & formatting
    const processed = await processAIOutput({
      title: post.title,
      content: enrichedContent,
      keywords: [queries[0] || post.focusKeyword || post.title, ...(post.tags || [])],
      focusKeyword: post.focusKeyword || queries[0] || '',
      category: post.category,
      length: 'long',
      slug: post.slug,
      seoTitle: post.seoTitle,
      seoDescription: post.seoDescription
    });

    post.content = processed.content;
    post.tags = processed.tags;
    if (processed.seoTitle) post.seoTitle = processed.seoTitle;
    if (processed.seoDescription) {
      post.seoDescription = processed.seoDescription;
      post.excerpt = processed.seoDescription;
    }

    // Recalculate SEO score
    const { calculateSeoScore } = require('../../shared/utils/seoAuditor');
    const audit = calculateSeoScore(post);
    post.seoScore = audit.score;

    await post.save();

    // Step 3: Trigger Google Indexing API ping
    let pingStatus = 'skipped';
    try {
      const { pingUrlIndexing } = require('../../shared/services/googleIndexingService');
      const siteUrlRaw = env.siteUrl || 'https://www.digitalhomeblog.in';
      const fullUrl = `${siteUrlRaw.replace(/\/$/, '')}${pagePath}`;
      await pingUrlIndexing(fullUrl);
      pingStatus = 'success';
    } catch (pingErr) {
      console.warn('[Post Controller] Auto-indexing ping failed:', pingErr.message);
      pingStatus = 'error';
    }

    return res.json({
      success: true,
      message: 'Post successfully boosted with GSC search data & submitted for indexing!',
      queriesFound: queries.slice(0, 10),
      seoScore: audit.score,
      overallVisibilityIndex: audit.overallVisibilityIndex,
      pingStatus,
      data: post
    });
  } catch (err) {
    console.error('Boost with GSC failed:', err);
    return res.status(500).json({ success: false, message: err.message });
  }
}

module.exports = {
  listPublishedPosts,
  listAdminPosts,
  getPostBySlug,
  getAdminPostById,
  createPost,
  updatePost,
  deletePost,
  listCategories,
  siteMeta,
  sitemap,
  webStoriesSitemap,
  robots,
  rssFeed,
  searchPosts,
  likePost,
  getHomepageData,
  pingPostIndexing,
  sharePostToTelegram,
  sharePostToWhatsapp,
  optimizePostSEO,
  boostPostWithGSC
};

