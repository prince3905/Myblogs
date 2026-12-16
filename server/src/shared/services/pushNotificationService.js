const axios = require('axios');
const mongoose = require('mongoose');
const { logAutomation } = require('../utils/automationLogger');

const DAILY_AUTO_PUSH_CAP = 3;
const MONTHLY_AUTO_PUSH_CAP = 90;
const MIN_AUTO_PUSH_GAP_MS = 3.5 * 60 * 60 * 1000; // Minimum 3.5 hours between auto-pushes
const IST_OFFSET_MS = 5.5 * 60 * 60 * 1000;

function getIstWindowBounds() {
  const nowUtc = Date.now();
  const nowIst = new Date(nowUtc + IST_OFFSET_MS);

  const startOfIstDay = new Date(Date.UTC(nowIst.getUTCFullYear(), nowIst.getUTCMonth(), nowIst.getUTCDate()) - IST_OFFSET_MS);
  const startOfIstMonth = new Date(Date.UTC(nowIst.getUTCFullYear(), nowIst.getUTCMonth(), 1) - IST_OFFSET_MS);

  return { startOfIstDay, startOfIstMonth };
}

function resolvePushTargetUrl(post) {
  if (post.canonicalUrl && typeof post.canonicalUrl === 'string' && post.canonicalUrl.startsWith('http')) {
    return post.canonicalUrl;
  }
  if (post.slug) {
    const isAlert = post.urlType === 'alert' || Boolean(post.boardName || post.officialApplyUrl || post.sourceUrl);
    if (isAlert) {
      return `https://www.digitalhomeblog.in/india/sarkari-jobs/${post.slug}`;
    }
    const catSlug = (post.category || '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/(^-|-$)/g, '') || 'sarkari-jobs-exams';
    return `https://www.digitalhomeblog.in/blog/${catSlug}/${post.slug}`;
  }
  return 'https://www.digitalhomeblog.in/india/sarkari-jobs';
}

/**
 * High-Speed Broadcast Service for OneSignal Web Push Notifications (Chrome & Mobile)
 * Enforces daily (3/day), monthly (90/month), cooldown (3.5h), and duplicate-slug protections.
 * @param {Object} post - Published Blog Post or Live Alert
 * @param {Object} options - { isAuto?: boolean, bypassCap?: boolean, slotLabel?: string }
 */
async function sendPushNotification(post, options = {}) {
  const appId = process.env.ONESIGNAL_APP_ID || '1be67f5d-ed1b-4f97-acf8-2f711447cc10';
  const apiKey = process.env.ONESIGNAL_API_KEY;

  if (!appId || !apiKey) {
    return { success: false, message: 'OneSignal credentials not configured in environment.' };
  }

  try {
    if (mongoose.connection && mongoose.connection.readyState === 1) {
      const AutomationLog = mongoose.models.AutomationLog || require('../../modules/admin/automationLog.model');

      // 1. Duplicate-slug protection (never re-notify same post/vacancy within 14 days)
      if (post.slug) {
        const fourteenDaysAgo = new Date(Date.now() - 14 * 24 * 60 * 60 * 1000);
        const alreadySent = await AutomationLog.findOne({
          service: 'PUSH_NOTIFICATION',
          action: 'BROADCAST_SENT',
          'metadata.slug': post.slug,
          createdAt: { $gte: fourteenDaysAgo }
        }).select('_id').lean();
        if (alreadySent) {
          return { success: false, skipped: true, reason: 'Already notified for this slug' };
        }
      }

      // 2. Strict Daily (3/day), Monthly (90/month), and Cooldown (3.5h) caps for auto-pushes
      if (options.isAuto && !options.bypassCap) {
        const { startOfIstDay, startOfIstMonth } = getIstWindowBounds();

        const [todayCount, monthCount, latestPush] = await Promise.all([
          AutomationLog.countDocuments({
            service: 'PUSH_NOTIFICATION',
            action: 'BROADCAST_SENT',
            createdAt: { $gte: startOfIstDay }
          }),
          AutomationLog.countDocuments({
            service: 'PUSH_NOTIFICATION',
            action: 'BROADCAST_SENT',
            createdAt: { $gte: startOfIstMonth }
          }),
          AutomationLog.findOne({
            service: 'PUSH_NOTIFICATION',
            action: 'BROADCAST_SENT'
          }).sort({ createdAt: -1 }).select('createdAt').lean()
        ]);

        if (todayCount >= DAILY_AUTO_PUSH_CAP) {
          return { success: false, skipped: true, reason: `Daily IST cap (${DAILY_AUTO_PUSH_CAP}/day) reached` };
        }
        if (monthCount >= MONTHLY_AUTO_PUSH_CAP) {
          return { success: false, skipped: true, reason: `Monthly cap (${MONTHLY_AUTO_PUSH_CAP}/month) reached` };
        }
        if (latestPush && (Date.now() - new Date(latestPush.createdAt).getTime()) < MIN_AUTO_PUSH_GAP_MS) {
          return { success: false, skipped: true, reason: 'Minimum 3.5h cooldown active between alerts' };
        }
      }
    }

    const title = (post.title || '').replace(/\s*\|\s*(Digital Home|Sarkari Result)\s*$/i, '').trim();
    const message = post.excerpt || post.summary || 'नया सरकारी जॉब अलर्ट, एडमिट कार्ड या रिजल्ट जारी। अभी डायरेक्ट लिंक देखें।';
    const postUrl = resolvePushTargetUrl(post);
    let imageUrl = 'https://www.digitalhomeblog.in/og-sarkari-banner-1200x675.webp';
    if (post.featuredImage && typeof post.featuredImage === 'string' && post.featuredImage.startsWith('http') && post.featuredImage.length < 1000) {
      imageUrl = post.featuredImage;
    }

    const payload = {
      app_id: appId,
      included_segments: ['Total Subscriptions'],
      headings: { en: `🔔 ${title.slice(0, 65)}` },
      contents: { en: message.slice(0, 120) },
      url: postUrl,
      big_picture: imageUrl,
      chrome_web_image: imageUrl,
      data: { postId: post._id, slug: post.slug, category: post.category }
    };

    const response = await axios.post('https://onesignal.com/api/v1/notifications', payload, {
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Authorization': `Key ${apiKey}`
      },
      timeout: 10000
    });

    const recipients = response.data?.recipients || 0;
    console.log(`[OneSignal Push${options.slotLabel ? ` - ${options.slotLabel}` : ''}] Broadcast sent for "${title}" (Recipients: ${recipients})`);

    logAutomation({
      service: 'PUSH_NOTIFICATION',
      level: 'INFO',
      action: 'BROADCAST_SENT',
      message: `Web push notification broadcasted${options.slotLabel ? ` (${options.slotLabel})` : ''} for "${title}" (Recipients: ${recipients})`,
      metadata: {
        postId: post._id,
        slug: post.slug,
        url: postUrl,
        slotLabel: options.slotLabel || 'MANUAL',
        title: title,
        recipients: recipients,
        notificationId: response.data?.id
      }
    }).catch(() => {});

    return { success: true, recipients, id: response.data?.id };
  } catch (err) {
    const errorDetail = err.response?.data?.errors ? JSON.stringify(err.response.data.errors) : (err.response?.data?.message || err.message);
    console.warn('[OneSignal Push] Notice:', errorDetail);

    logAutomation({
      service: 'PUSH_NOTIFICATION',
      level: 'WARN',
      action: 'BROADCAST_FAILED',
      message: `Web push broadcast warning for "${post.title}": ${errorDetail}`,
      metadata: {
        postId: post._id,
        slug: post.slug,
        error: errorDetail
      }
    }).catch(() => {});

    return { success: false, error: errorDetail };
  }
}

/**
 * Peak-Hour Targeted Push Dispatcher (Runs 3x daily in IST: 9:15 AM, 1:45 PM, 7:30 PM)
 * Selects the single highest-demand fresh un-notified Sarkari alert or blog post from the last 48 hours.
 */
async function dispatchPeakHourPushNotification(slotLabel = 'PEAK_SLOT') {
  if (!mongoose.connection || mongoose.connection.readyState !== 1) {
    return { success: false, reason: 'DB not connected' };
  }

  try {
    const LiveAlert = mongoose.models.LiveAlert || require('../../modules/liveAlerts/liveAlert.model');
    const BlogPost = mongoose.models.BlogPost || require('../../modules/posts/post.model');
    const AutomationLog = mongoose.models.AutomationLog || require('../../modules/admin/automationLog.model');

    const fourteenDaysAgo = new Date(Date.now() - 14 * 24 * 60 * 60 * 1000);
    const fortyEightHoursAgo = new Date(Date.now() - 48 * 60 * 60 * 1000);

    const recentSentLogs = await AutomationLog.find({
      service: 'PUSH_NOTIFICATION',
      action: 'BROADCAST_SENT',
      createdAt: { $gte: fourteenDaysAgo }
    }).select('metadata.slug').lean();

    const notifiedSlugs = new Set(recentSentLogs.map(l => l.metadata?.slug).filter(Boolean));

    // Fetch fresh active alerts (prioritize URGENT tier first, then newest)
    const candidateAlerts = await LiveAlert.find({
      status: { $in: ['active', 'published'] },
      isGlobal: { $ne: true },
      isIndexable: { $ne: false },
      slug: { $exists: true, $type: 'string', $ne: '' },
      createdAt: { $gte: fortyEightHoursAgo }
    })
      .select('_id title slug boardName state category lastDate indexingPriority createdAt parsedPostDate')
      .sort({ parsedPostDate: -1, createdAt: -1 })
      .limit(40)
      .lean();

    const unnotifiedAlerts = candidateAlerts.filter(a => !notifiedSlugs.has(a.slug));
    // Prefer URGENT (SSC, Railway, Police, Admit Card, Result, TET, Bank) over NORMAL/LOW
    const urgentAlert = unnotifiedAlerts.find(a => a.indexingPriority === 'URGENT');
    const normalAlert = unnotifiedAlerts.find(a => a.indexingPriority === 'NORMAL');
    const chosenAlert = urgentAlert || normalAlert || unnotifiedAlerts[0];

    if (chosenAlert) {
      return await sendPushNotification({
        _id: chosenAlert._id,
        title: chosenAlert.title,
        slug: chosenAlert.slug,
        boardName: chosenAlert.boardName,
        category: chosenAlert.category,
        urlType: 'alert',
        excerpt: `${chosenAlert.boardName || 'Govt Board'} (${chosenAlert.state || 'All India'}): ${chosenAlert.category || 'Recruitment'} जारी। डायरेक्ट आधिकारिक लिंक देखें।`
      }, { isAuto: true, slotLabel });
    }

    // Fallback to latest fresh published BlogPost if no new alert found in last 48h
    const candidatePosts = await BlogPost.find({
      status: 'published',
      isGlobal: { $ne: true },
      isIndexable: { $ne: false },
      slug: { $exists: true, $type: 'string', $ne: '' },
      publishedAt: { $gte: fortyEightHoursAgo }
    })
      .select('_id title slug category excerpt featuredImage indexingPriority publishedAt')
      .sort({ publishedAt: -1 })
      .limit(15)
      .lean();

    const chosenPost = candidatePosts.find(p => !notifiedSlugs.has(p.slug));
    if (chosenPost) {
      return await sendPushNotification(chosenPost, { isAuto: true, slotLabel });
    }

    return { success: false, skipped: true, reason: 'No fresh un-notified urgent alerts/posts in last 48h' };
  } catch (err) {
    console.error(`[OneSignal Peak Dispatcher] Error in ${slotLabel}:`, err.message);
    return { success: false, error: err.message };
  }
}

module.exports = { sendPushNotification, dispatchPeakHourPushNotification };
