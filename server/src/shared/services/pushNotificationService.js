const axios = require('axios');
const mongoose = require('mongoose');
const { logAutomation } = require('../utils/automationLogger');

const DAILY_AUTO_PUSH_CAP = 3;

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
 * @param {Object} post - Published Blog Post or Live Alert
 * @param {Object} options - { isAuto?: boolean, bypassCap?: boolean }
 */
async function sendPushNotification(post, options = {}) {
  const appId = process.env.ONESIGNAL_APP_ID || '1be67f5d-ed1b-4f97-acf8-2f711447cc10';
  const apiKey = process.env.ONESIGNAL_API_KEY;

  if (!appId || !apiKey) {
    return { success: false, message: 'OneSignal credentials not configured in environment.' };
  }

  try {
    // Shared Daily Cap & Duplicate Prevention for Auto-Broadcasts (protects subscriber retention)
    if (mongoose.connection && mongoose.connection.readyState === 1) {
      const AutomationLog = mongoose.models.AutomationLog || require('../../modules/admin/automationLog.model');
      if (post.slug) {
        const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
        const alreadySent = await AutomationLog.findOne({
          service: 'PUSH_NOTIFICATION',
          action: 'BROADCAST_SENT',
          'metadata.slug': post.slug,
          createdAt: { $gte: sevenDaysAgo }
        }).select('_id').lean();
        if (alreadySent) {
          return { success: false, skipped: true, reason: 'Already notified for this slug' };
        }
      }

      if (options.isAuto && !options.bypassCap) {
        const startOfToday = new Date();
        startOfToday.setHours(0, 0, 0, 0);
        const todayCount = await AutomationLog.countDocuments({
          service: 'PUSH_NOTIFICATION',
          action: 'BROADCAST_SENT',
          createdAt: { $gte: startOfToday }
        });
        if (todayCount >= DAILY_AUTO_PUSH_CAP) {
          return { success: false, skipped: true, reason: `Daily auto-push cap (${DAILY_AUTO_PUSH_CAP}) reached` };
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
    console.log(`[OneSignal Push] Broadcast sent for "${title}" (Recipients: ${recipients})`);

    logAutomation({
      service: 'PUSH_NOTIFICATION',
      level: 'INFO',
      action: 'BROADCAST_SENT',
      message: `Web push notification broadcasted for "${title}" (Recipients: ${recipients})`,
      metadata: {
        postId: post._id,
        slug: post.slug,
        url: postUrl,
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

module.exports = { sendPushNotification };
