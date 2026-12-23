import { useEffect, useState, useRef } from 'react';
import { Box, Typography, Paper } from '@mui/material';
import { request } from '../shared/lib/api';

const labels = {
  sidebar: 'Sidebar Ad',
  incontent: 'In-Content Ad',
  afterpost: 'After Post Ad',
};

const defaultMinHeights = {
  sidebar: 250,
  incontent: 120,
  afterpost: 160,
};

const ADS_CACHE_KEY = 'dh_ads_cfg_v1';

let cachedAdsData = null;
let pendingAdsPromise = null;

function readSessionAdsCache() {
  try {
    if (typeof window === 'undefined' || !window.sessionStorage) return null;
    const raw = window.sessionStorage.getItem(ADS_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object' && Date.now() - (parsed.ts || 0) < 5 * 60 * 1000) {
      return parsed.data || null;
    }
  } catch (e) {}
  return null;
}

function writeSessionAdsCache(data) {
  try {
    if (typeof window === 'undefined' || !window.sessionStorage) return;
    window.sessionStorage.setItem(ADS_CACHE_KEY, JSON.stringify({ ts: Date.now(), data: data || {} }));
  } catch (e) {}
}

function fetchAdsData() {
  if (cachedAdsData) return Promise.resolve(cachedAdsData);
  if (pendingAdsPromise) return pendingAdsPromise;
  const sessionData = readSessionAdsCache();
  if (sessionData) {
    cachedAdsData = sessionData;
    return Promise.resolve(cachedAdsData);
  }
  pendingAdsPromise = request('/api/ads')
    .then(data => {
      cachedAdsData = data || {};
      writeSessionAdsCache(cachedAdsData);
      return cachedAdsData;
    })
    .catch(() => {
      pendingAdsPromise = null;
      return {};
    });
  return pendingAdsPromise;
}

// Eager preload ads configuration to prevent layout shift (seed synchronously from sessionStorage)
if (typeof window !== 'undefined') {
  const cachedSession = readSessionAdsCache();
  if (cachedSession) {
    cachedAdsData = cachedSession;
  } else {
    fetchAdsData();
  }
}

function resolveSlotCode(data, format) {
  if (!data) return '';
  if (data[format]) return data[format];
  if (format === 'horizontal' || format === 'infeed') {
    return data.incontent || data.afterpost || data.sidebar || '';
  }
  return '';
}

export default function AdSlot({ format = 'sidebar', style }) {
  const [code, setCode] = useState(() => (cachedAdsData ? resolveSlotCode(cachedAdsData, format) : null));
  const [loaded, setLoaded] = useState(() => Boolean(cachedAdsData));
  const ref = useRef(null);

  const minH = defaultMinHeights[format] || 250;

  useEffect(() => {
    fetchAdsData()
      .then(data => {
        setCode(resolveSlotCode(data, format));
        setLoaded(true);
      })
      .catch(() => setLoaded(true));
  }, [format]);

  useEffect(() => {
    if (!code || !ref.current) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      if (cancelled || !ref.current) return;
      const div = document.createElement('div');
      div.innerHTML = code;
      const scripts = div.querySelectorAll('script');
      scripts.forEach(oldScript => {
        const src = oldScript.getAttribute('src') || '';
        if (src.includes('adsbygoogle.js')) {
          oldScript.parentNode?.removeChild(oldScript);
          return;
        }
        const newScript = document.createElement('script');
        Array.from(oldScript.attributes).forEach(attr => {
          newScript.setAttribute(attr.name, attr.value);
        });
        newScript.textContent = oldScript.textContent;
        oldScript.parentNode?.removeChild(oldScript);
        div.appendChild(newScript);
      });
      ref.current.innerHTML = '';
      ref.current.appendChild(div);
    }, 150);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [code]);

  if (!loaded) {
    return <Box className="ad-slot-container" sx={{ minHeight: minH, width: '100%', my: 3.5, ...style }} />;
  }

  // Google AdSense Compliance: Never display empty dashed placeholder boxes to visitors
  if (!code) {
    return null;
  }

  // Google AdSense Compliance: Mandatory disclosure label & safe margin to prevent accidental clicks
  return (
    <Box className="ad-slot-container" sx={{ minHeight: minH, width: '100%', my: 4, textAlign: 'center', ...style }}>
      <Typography
        variant="caption"
        sx={{
          display: 'block',
          fontSize: '0.65rem',
          color: 'text.disabled',
          letterSpacing: '0.08em',
          mb: 0.75,
          textTransform: 'uppercase'
        }}
      >
        Advertisement / विज्ञापन
      </Typography>
      <Box ref={ref} sx={{ minHeight: minH - 24, overflow: 'hidden' }} />
    </Box>
  );
}
