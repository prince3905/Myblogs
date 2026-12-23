import { Link, useParams } from 'react-router-dom';
import { Container, Typography, Box, Button, Chip, CircularProgress, Alert, Divider, Paper, Avatar, Grid } from '@mui/material';
import Layout from '../components/Layout';
import PostCard from '../components/PostCard';
import Seo from '../components/Seo';
import ReadingProgress from '../../../components/ReadingProgress';
import LikeButton from '../../../components/LikeButton';
import CommentSection from '../components/CommentSection';
import SocialShare from '../../../components/SocialShare';
import TableOfContents from '../../../components/TableOfContents';
import AdSlot from '../../../components/AdSlot';
import TelegramRedirectModal from '../../../components/TelegramRedirectModal';
import WhatsappChannelBanner from '../../../components/WhatsappChannelBanner';
import MonetizationOn from '@mui/icons-material/MonetizationOn';
import Info from '@mui/icons-material/Info';
import PictureAsPdf from '@mui/icons-material/PictureAsPdf';
import CalendarToday from '@mui/icons-material/CalendarToday';
import AccessTime from '@mui/icons-material/AccessTime';
import WhatsApp from '@mui/icons-material/WhatsApp';
import { useEffect, useState } from 'react';
import { useToast } from '../../../components/Toast';
import Prism from 'prismjs';
import { optimizeImage } from '../../../shared/lib/images';
import 'prismjs/themes/prism-tomorrow.css';
import 'prismjs/components/prism-javascript';
import 'prismjs/components/prism-css';
import 'prismjs/components/prism-jsx';
import { usePost } from '../../../hooks/usePost';
import { postUrl, catSlug } from '../../../shared/lib/category';
import PostInlineShare from '../../../components/PostInlineShare';
import NotFoundPage from './NotFoundPage';

const HERO_PHOTOS = [
  'https://images.unsplash.com/photo-1542831371-29b0f74f9713?w=700&q=80',
  'https://images.unsplash.com/photo-1499750310107-5fef28a66643?w=700&q=80',
  'https://images.unsplash.com/photo-1498050108023-c5249f4df085?w=700&q=80',
  'https://images.unsplash.com/photo-1517694712202-14dd9538aa97?w=700&q=80',
  'https://images.unsplash.com/photo-1461749280684-dccba630e2f6?w=700&q=80',
  'https://images.unsplash.com/photo-1504384308090-c894fdcc538d?w=700&q=80',
  'https://images.unsplash.com/photo-1486312338219-ce68d2c6f44d?w=700&q=80',
  'https://images.unsplash.com/photo-1526374965328-7f61d4dc18c5?w=700&q=80',
  'https://images.unsplash.com/photo-1497366216548-37526070297c?w=700&q=80',
  'https://images.unsplash.com/photo-1504639725590-34d0984388bd?w=700&q=80',
  'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=700&q=80',
  'https://images.unsplash.com/photo-1517245386807-bb43f82c33c4?w=700&q=80',
  'https://images.unsplash.com/photo-1559526324-593bc073d938?w=700&q=80',
  'https://images.unsplash.com/photo-1522071820081-009f0129c71c?w=700&q=80',
  'https://images.unsplash.com/photo-1516321497487-e288fb19713f?w=700&q=80',
];

function extractFaqs(content) {
  if (!content) return [];
  const faqs = [];
  const regex = /<h[23][^>]*>(?:Question:\s*)?([^<]+\?)\s*<\/h[23]>\s*<p[^>]*>([\s\S]*?)<\/p>/gi;
  let match;
  while ((match = regex.exec(content)) !== null) {
    const question = match[1].trim();
    const answer = match[2].replace(/<[^>]*>/g, '').trim();
    if (question && answer) {
      faqs.push({
        '@type': 'Question',
        name: question,
        acceptedAnswer: {
          '@type': 'Answer',
          text: answer
        }
      });
    }
  }
  return faqs;
}

function pickHero(title) {
  if (!title) return HERO_PHOTOS[0];
  const hash = title.split('').reduce((a, c) => a + c.charCodeAt(0), 0);
  return HERO_PHOTOS[Math.abs(hash) % HERO_PHOTOS.length];
}

function cleanDevanagari(text) {
  if (!text) return '';
  
  // 1. Map of common Hindi terms to English equivalents
  const translationMap = {
    'विभाग': 'Board / Department',
    'कुल पद': 'Total Vacancies',
    'अंतिम तिथि': 'Last Date to Apply',
    'ऑनलाइन आवेदन शुरू': 'Application Start Date',
    'आवेदन शुरू': 'Application Start Date',
    'आवेदन शुल्क': 'Application Fee',
    'सामान्य': 'General',
    'ओबीसी': 'OBC',
    'ईडब्ल्यूएस': 'EWS',
    'एसटी': 'ST',
    'एससी': 'SC',
    'आयु सीमा': 'Age Limit',
    'न्यूनतम आयु': 'Minimum Age',
    'अधिकतम आयु': 'Maximum Age',
    'पात्रता': 'Eligibility',
    'योग्यता': 'Eligibility',
    'परीक्षा तिथि': 'Exam Date',
    'प्रवेश पत्र': 'Admit Card',
    'परिणाम': 'Result',
    'वेतनमान': 'Salary',
    'चयन प्रक्रिया': 'Selection Process',
    'इवेंट नाम': 'Event Name',
    'शुरू/अंतिम तिथि': 'Date Range',
    'तिथि': 'Date',
    'महत्वपूर्ण तिथियां': 'Important Dates',
    'महत्वपूर्ण लिंक': 'Important Links',
    'ऑपरेटर': 'Operator',
    'जूनियर असिस्टेंट': 'Junior Assistant',
    'विभिन्न पद': 'Various Posts',
    'सरकारी नौकरी का सुनहरा मौका, तुरंत करें आवेदन': 'Apply Online',
    'रुपये': 'INR',
    'शुल्क': 'Fee'
  };

  let cleanText = text;
  Object.keys(translationMap).forEach(key => {
    const regex = new RegExp(key, 'gi');
    cleanText = cleanText.replace(regex, translationMap[key]);
  });

  // 2. Map Hindi months to English
  const monthsMap = {
    'जनवरी': 'January', 'फरवरी': 'February', 'मार्च': 'March', 'अप्रैल': 'April',
    'मई': 'May', 'जून': 'June', 'जुलाई': 'July', 'अगस्त': 'August',
    'सितंबर': 'September', 'अक्टूबर': 'October', 'नवंबर': 'November', 'दिसंबर': 'December'
  };
  Object.keys(monthsMap).forEach(m => {
    cleanText = cleanText.replace(new RegExp(m, 'gi'), monthsMap[m]);
  });

  // 3. Remove nested parentheses repetitions caused by bilingual inputs
  cleanText = cleanText
    .replace(/Board \/ Department \(Board\)/gi, 'Board')
    .replace(/Total Vacancies \(Total Vacancies\)/gi, 'Total Vacancies')
    .replace(/Last Date to Apply \(Last Date\)/gi, 'Last Date');

  // 4. Strip any remaining Devanagari (Hindi) unicode characters
  cleanText = cleanText.replace(/[\u0900-\u097F]+/g, '');

  // 5. Cleanup spacing & trailing punctuation
  cleanText = cleanText
    .replace(/\s*\(\s*\)/g, '')
    .replace(/:\s*$/, '')
    .replace(/[ \t]+/g, ' ')
    .trim();

  return cleanText;
}

function parseTableSpecs(htmlContent) {
  if (!htmlContent) return [];
  const specs = [];

  const clean = (val) => {
    return val
      .replace(/&nbsp;/g, ' ')
      .replace(/&amp;/g, '&')
      .replace(/[\r\n\t]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  };

  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(htmlContent, 'text/html');

    // 1. Extract from modern quick-highlights-box
    const highlightCards = doc.querySelectorAll('.quick-highlights-box div');
    highlightCards.forEach(el => {
      // Skip container divs (which contain child divs)
      if (el.querySelector('div')) return;

      const keySpan = el.querySelector('span');
      const valStrong = el.querySelector('strong');
      if (keySpan && valStrong) {
        let key = clean(keySpan.textContent);
        let value = clean(valStrong.textContent);
        if (key.endsWith(':')) key = key.slice(0, -1).trim();
        if (key && value) {
          specs.push({ key, value });
        }
      }
    });

    // 2. Extract from any table rows (handles 2-column, 3-column, etc.)
    const tableRows = doc.querySelectorAll('table tr');
    tableRows.forEach(row => {
      // Skip table header rows
      if (row.querySelector('th')) return;

      const cells = Array.from(row.querySelectorAll('td')).map(cell => clean(cell.textContent));
      if (cells.length >= 2) {
        let key = cells[0];
        // Filter out empty cell indicators like '-'
        const valueParts = cells.slice(1).filter(c => c && c !== '-' && c !== '—');
        const value = valueParts.join(' / ');

        if (key.endsWith(':')) key = key.slice(0, -1).trim();

        const lowerKey = key.toLowerCase();
        const lowerVal = value.toLowerCase();

        // Skip utility rows, link instructions, download buttons
        if (
          !key || !value ||
          lowerKey.includes('click') || lowerVal.includes('click') ||
          lowerKey.includes('download') || lowerVal.includes('download') ||
          lowerKey.includes('link') || lowerVal.includes('link') ||
          lowerKey.includes('official website') || lowerVal.includes('official website') ||
          lowerKey.includes('apply') || lowerVal.includes('apply') ||
          lowerKey.includes('महत्वपूर्ण') || lowerKey.includes('लिंक') ||
          lowerKey === 'category' || lowerKey === 'dates' ||
          key.length > 60 || value.length > 250
        ) {
          return;
        }

        // Avoid duplicates if already parsed from quick-highlights
        if (!specs.some(s => s.key.toLowerCase() === key.toLowerCase())) {
          specs.push({ key, value });
        }
      }
    });
  } catch (err) {
    console.error('Error parsing table specs:', err);
  }

  return specs;
}

export default function PostPage() {
  const { slug, category } = useParams();
  const { post, loading, error } = usePost(slug);
  const { addToast } = useToast();
  const [pdfGenerating, setPdfGenerating] = useState(false);
  const [redirectModalOpen, setRedirectModalOpen] = useState(false);
  const [pendingRedirectUrl, setPendingRedirectUrl] = useState('');

  const handleContentClick = (e) => {
    const linkEl = e.target.closest('.btn-link-action');
    if (linkEl) {
      const targetUrl = linkEl.getAttribute('href');
      if (targetUrl && !targetUrl.startsWith('#') && !targetUrl.startsWith('javascript:')) {
        e.preventDefault();
        setPendingRedirectUrl(targetUrl);
        setRedirectModalOpen(true);
      }
    }
  };

  useEffect(() => {
    if (post && post.content) {
      setTimeout(() => {
        Prism.highlightAll();
      }, 100);
    }
  }, [post]);

  if (loading) {
    return (
      <Layout>
        <Container maxWidth="md" sx={{ py: { xs: 3, md: 5 } }}>
          <Box className="dh-shimmer" sx={{ width: '28%', height: 22, borderRadius: '999px', mb: 2 }} />
          <Box className="dh-shimmer" sx={{ width: '92%', height: 34, borderRadius: '8px', mb: 1.2 }} />
          <Box className="dh-shimmer" sx={{ width: '68%', height: 30, borderRadius: '8px', mb: 3 }} />
          <Box className="dh-shimmer" sx={{ width: '100%', height: { xs: 200, sm: 320 }, borderRadius: '16px', mb: 3.5 }} />
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1.4 }}>
            <Box className="dh-shimmer" sx={{ width: '100%', height: 15, borderRadius: '6px' }} />
            <Box className="dh-shimmer" sx={{ width: '96%', height: 15, borderRadius: '6px' }} />
            <Box className="dh-shimmer" sx={{ width: '88%', height: 15, borderRadius: '6px' }} />
            <Box className="dh-shimmer" sx={{ width: '93%', height: 15, borderRadius: '6px' }} />
            <Box className="dh-shimmer" sx={{ width: '72%', height: 15, borderRadius: '6px' }} />
          </Box>
        </Container>
      </Layout>
    );
  }

  if (error || !post) {
    return <NotFoundPage />;
  }

  const heroImage = optimizeImage(post.featuredImage || pickHero(post.title), 1000, 600);

  const generateBrandedPDF = async () => {
    if (pdfGenerating) return;
    setPdfGenerating(true);
    addToast('Preparing PDF summary. This might take a few seconds... 📄', 'info');
    try {
      const { jsPDF } = await import('jspdf');
      const html2canvasModule = await import('html2canvas');
      const html2canvas = html2canvasModule.default || html2canvasModule;

      // 1. Create a temporary container for flat print block elements
      const printContainer = document.createElement('div');
      printContainer.style.position = 'fixed';
      printContainer.style.left = '-9999px';
      printContainer.style.top = '0';
      printContainer.style.width = '700px'; // Set to 700px width for clean A4 printing proportions
      printContainer.style.backgroundColor = '#ffffff';
      printContainer.style.padding = '25px';
      printContainer.style.boxSizing = 'border-box';
      printContainer.style.fontFamily = 'sans-serif';
      document.body.appendChild(printContainer);
      
      const productionOrigin = window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1' ? 'https://www.digitalhomeblog.in' : window.location.origin;
      const canonicalUrl = `${productionOrigin}${postUrl(post)}`;

      // 2. Add header blocks
      printContainer.innerHTML = `
        <div style="background-color: #10b981; padding: 22px; border-radius: 12px; margin-bottom: 20px; color: #ffffff; font-family: sans-serif;">
          <h1 style="margin: 0; font-size: 26px; font-weight: 800; letter-spacing: 0.5px;">DIGITAL HOME BLOG</h1>
          <p style="margin: 4px 0 0 0; font-size: 13px; opacity: 0.9;">Fastest Government Jobs & Exam Alerts Portal</p>
        </div>
        <div style="margin-bottom: 15px; font-family: sans-serif;">
          <h2 style="font-size: 20px; font-weight: 800; color: #1e293b; margin: 0 0 10px 0; line-height: 1.4;">${post.title}</h2>
          <p style="font-size: 13px; color: #64748b; margin: 0;">
            Category: <strong style="color: #10b981;">${post.category}</strong> &nbsp;|&nbsp; Published: ${new Date(post.publishedAt || post.createdAt).toLocaleDateString()}
          </p>
        </div>
        <div style="margin-bottom: 25px;">
          <hr style="border: 0; border-top: 1px solid #e2e8f0; margin: 0;" />
        </div>
      `;

      // 3. Append direct children of content (individual paragraphs/tables/lists)
      const contentEl = document.querySelector('.blog-content');
      if (!contentEl) {
        console.error('Blog content container not found!');
        document.body.removeChild(printContainer);
        return;
      }
      const contentClone = contentEl.cloneNode(true);
      const ads = contentClone.querySelectorAll('.ad-slot, ins, script, iframe');
      ads.forEach(ad => ad.remove());
      
      const contentChildren = Array.from(contentClone.children);
      contentChildren.forEach(child => {
        child.style.marginBottom = '15px';
        child.style.fontFamily = 'sans-serif';
        printContainer.appendChild(child);
      });

      // 4. Append promotional and CTA blocks
      const promoDiv = document.createElement('div');
      promoDiv.style.marginBottom = '20px';
      promoDiv.innerHTML = `
        <div style="padding: 22px; border: 2px solid #10b981; border-radius: 12px; background-color: #f8fafc; font-family: sans-serif;">
          <div style="margin-bottom: 15px; padding: 10px 15px; background-color: #e0f2fe; border-left: 4px solid #0284c7; border-radius: 4px; font-size: 13px; color: #0369a1; display: flex; align-items: center; gap: 8px;">
            <span>📢</span>
            <strong>Join Our Telegram Channel for Live Updates: </strong>
            <a href="https://t.me/SarkariJob_DigitalHome" style="color: #2563eb; font-weight: 700; text-decoration: underline;">t.me/SarkariJob_DigitalHome</a>
          </div>
          <h3 style="margin-top: 0; color: #10b981; font-weight: 800; font-size: 16px; margin-bottom: 12px;">🚀 Free Student Utility Services (100% Free & No Ads):</h3>
          <div style="display: grid; grid-template-columns: 1fr 1fr; gap: 15px;">
            <div>
              <strong style="color: #0f172a; font-size: 13px;">⭐ 1. Live Job Alerts Portal:</strong><br/>
              <a href="${productionOrigin}/job-alerts" style="color: #2563eb; text-decoration: none; font-size: 13px; font-weight: 600;">digitalhomeblog.in/job-alerts</a>
            </div>
            <div>
              <strong style="color: #0f172a; font-size: 13px;">📷 2. Free Resizer & PDF Tools:</strong><br/>
              <a href="${productionOrigin}/tools" style="color: #2563eb; text-decoration: none; font-size: 13px; font-weight: 600;">digitalhomeblog.in/tools</a>
            </div>
            <div>
              <strong style="color: #0f172a; font-size: 13px;">🎮 3. Brain Booster Kids Games:</strong><br/>
              <a href="${productionOrigin}/games" style="color: #2563eb; text-decoration: none; font-size: 13px; font-weight: 600;">digitalhomeblog.in/games</a>
            </div>
            <div>
              <strong style="color: #0f172a; font-size: 13px;">📰 4. Tech, Health & AI Blog:</strong><br/>
              <a href="${productionOrigin}/blog" style="color: #2563eb; text-decoration: none; font-size: 13px; font-weight: 600;">digitalhomeblog.in/blog</a>
            </div>
          </div>
          <p style="margin-bottom: 0; margin-top: 15px; font-style: italic; font-size: 12px; color: #64748b; border-top: 1px dashed #e2e8f0; padding-top: 10px;">
            Save this PDF & share it in your WhatsApp/Telegram groups to help other students!
          </p>
        </div>
      `;
      printContainer.appendChild(promoDiv);

      const applyDiv = document.createElement('div');
      applyDiv.style.marginBottom = '20px';
      applyDiv.innerHTML = `
        <div style="padding: 15px; border: 1px solid #ef4444; border-radius: 8px; background-color: #fef2f2; text-align: center; font-family: sans-serif;">
          <strong style="color: #b91c1c; font-size: 13px; display: block; margin-bottom: 4px;">👉 Click the Link Below to Apply & View Details Online:</strong>
          <a href="${canonicalUrl}" style="color: #2563eb; text-decoration: underline; font-size: 13px; word-break: break-all; font-weight: 600;">${canonicalUrl}</a>
        </div>
      `;
      printContainer.appendChild(applyDiv);

      const footerDiv = document.createElement('div');
      footerDiv.style.marginTop = '25px';
      footerDiv.innerHTML = `
        <div style="display: flex; justify-content: space-between; font-size: 11px; color: #94a3b8; font-family: sans-serif;">
          <span>This job alert document is downloaded from Digital Home Blog.</span>
          <span>Stay tuned for fast recruitment updates!</span>
        </div>
      `;
      printContainer.appendChild(footerDiv);

      // 5. Initialize PDF and pagination parameters
      const doc = new jsPDF('p', 'mm', 'a4');
      const primaryColor = [16, 185, 129];
      const pageHeight = 297; // mm
      const bottomMargin = 20; // mm
      const printableWidth = 185; // mm
      let currentY = 15; // mm

      const children = Array.from(printContainer.children);

      // 6. Draw each block element sequentially
      for (let i = 0; i < children.length; i++) {
        const node = children[i];
        
        try {
          // Render block to canvas
          const canvas = await html2canvas(node, {
            scale: 2,
            useCORS: true,
            logging: false,
            backgroundColor: '#ffffff'
          });

          if (canvas.width === 0 || canvas.height === 0) {
            continue;
          }

          // Convert canvas width/height ratio to printable PDF mm height
          const nodeHeight = (canvas.height * printableWidth) / canvas.width;
          if (isNaN(nodeHeight) || nodeHeight <= 0) {
            continue;
          }

          // If block overflows page printable limit, push to next page
          if (currentY + nodeHeight > pageHeight - bottomMargin) {
            doc.addPage();
            
            // Draw top banner header on secondary pages
            doc.setFillColor(...primaryColor);
            doc.rect(0, 0, 210, 15, 'F');
            doc.setTextColor(255, 255, 255);
            doc.setFont('helvetica', 'bold');
            doc.setFontSize(10);
            doc.text('DIGITAL HOME BLOG - Job Summary (Continued)', 15, 10);

            currentY = 25; // start below secondary page header banner
          }

          const imgData = canvas.toDataURL('image/jpeg', 0.95);
          doc.addImage(imgData, 'JPEG', 12, currentY, printableWidth, nodeHeight);

          // Make all links inside this block clickable in the PDF
          try {
            const scaleFactor = printableWidth / node.getBoundingClientRect().width;
            const nodeRect = node.getBoundingClientRect();
            const aTags = node.querySelectorAll('a');
            aTags.forEach(aTag => {
              const aHref = aTag.getAttribute('href');
              if (aHref && !aHref.startsWith('javascript:')) {
                const aRect = aTag.getBoundingClientRect();
                const xInNode = aRect.left - nodeRect.left;
                const yInNode = aRect.top - nodeRect.top;
                const wInNode = aRect.width;
                const hInNode = aRect.height;
                
                const xInPdf = 12 + (xInNode * scaleFactor);
                const yInPdf = currentY + (yInNode * scaleFactor);
                const wInPdf = wInNode * scaleFactor;
                const hInPdf = hInNode * scaleFactor;

                // Resolve relative URLs to absolute
                let targetUrl = aHref;
                if (targetUrl.startsWith('/')) {
                  targetUrl = `${window.location.origin}${targetUrl}`;
                }

                doc.link(xInPdf, yInPdf, wInPdf, hInPdf, { url: targetUrl });
              }
            });
          } catch (linkErr) {
            console.warn('Failed to add PDF links for node:', linkErr);
          }

          currentY += nodeHeight + 4; // Add spacing between sibling blocks
        } catch (nodeErr) {
          console.warn('Skipping unrenderable PDF node:', node, nodeErr);
        }
      }

      // 7. Cleanup DOM clone container
      document.body.removeChild(printContainer);

      const fileName = `${post.slug}-summary.pdf`;
      doc.save(fileName);
      addToast('PDF downloaded successfully! 🚀', 'success');
    } catch (err) {
      console.error('PDF Generation failed:', err);
      addToast('Failed to generate PDF summary. Please try again.', 'error');
    } finally {
      setPdfGenerating(false);
    }
  };

  return (
    <Layout>
       <ReadingProgress />
       {(() => {
         const isJobPost = post.category && (post.category.toLowerCase().includes('job') || post.category.toLowerCase().includes('sarkari') || post.category.toLowerCase().includes('exam'));
         return (
           <Seo 
              title={post.seoTitle || post.title} 
              description={post.seoDescription || post.excerpt}
              image={post.featuredImage}
              url={`${window.location.origin}${postUrl(post)}`}
              canonical={post.canonicalUrl}
              keywords={(post.seoKeywords || []).join(', ')}
              noindex={false}
              jsonLd={(() => {
            const blogPostingSchema = {
              '@context': 'https://schema.org',
              '@type': 'BlogPosting',
              headline: post.seoTitle || post.title,
              description: post.seoDescription || post.excerpt,
              image: post.featuredImage,
              datePublished: post.publishedAt,
              dateModified: post.updatedAt,
              author: { '@type': 'Person', name: 'Harry Prince' },
              publisher: { '@type': 'Organization', name: 'Digital Home' },
              mainEntityOfPage: {
                '@type': 'WebPage',
                '@id': `${window.location.origin}${postUrl(post)}`,
              },
            };

            const schemas = [blogPostingSchema];

            // Injects dynamic JobPosting Schema to get structural tables on Google listings
            if (post.category === 'Sarkari Jobs & Exams') {
              const specs = parseTableSpecs(post.content);
              const specMap = new Map(specs.map(s => [s.key.toLowerCase(), s.value]));

              let orgName = 'Sarkari Board';
              for (const [k, v] of specMap.entries()) {
                if (k.includes('board') || k.includes('organizer') || k.includes('विभाग') || k.includes('आयोजक')) {
                  orgName = v;
                  break;
                }
              }

              let validThrough = '';
              for (const [k, v] of specMap.entries()) {
                if (k.includes('last date') || k.includes('अंतिम तिथि') || k.includes('deadline')) {
                  const match = v.match(/(\d{2})[\/\-\.](\d{2})[\/\-\.](\d{4})/);
                  if (match) {
                    validThrough = `${match[3]}-${match[2]}-${match[1]}T23:59:59`;
                  } else {
                    const matchISO = v.match(/(\d{4})[\/\-\.](\d{2})[\/\-\.](\d{2})/);
                    if (matchISO) {
                      validThrough = `${matchISO[1]}-${matchISO[2]}-${matchISO[3]}T23:59:59`;
                    }
                  }
                  break;
                }
              }

              let locState = 'Uttar Pradesh';
              let locLocality = 'Lalitpur';
              let locStreet = 'Main Road, Lalitpur Office';
              let locPostal = '284403';

              const lowerTitle = post.title.toLowerCase();
              if (lowerTitle.includes('prayagraj') || lowerTitle.includes('allahabad')) {
                locLocality = 'Prayagraj';
                locPostal = '211001';
                locStreet = 'RRC Prayagraj HQ, Civil Lines';
              } else if (lowerTitle.includes('kanpur')) {
                locLocality = 'Kanpur';
                locPostal = '208001';
                locStreet = 'UPSRTC Depot, Kanpur Central';
              } else if (lowerTitle.includes('fatehpur')) {
                locLocality = 'Fatehpur';
                locPostal = '212601';
                locStreet = 'UPSRTC Station Road, Fatehpur';
              } else if (lowerTitle.includes('unnao')) {
                locLocality = 'Unnao';
                locPostal = '209801';
                locStreet = 'UPSRTC Depot, Unnao City';
              } else if (lowerTitle.includes('lucknow')) {
                locLocality = 'Lucknow';
                locPostal = '226001';
                locStreet = 'Hazratganj Road, Lucknow';
              } else if (lowerTitle.includes('delhi')) {
                locState = 'Delhi';
                locLocality = 'New Delhi';
                locPostal = '110001';
                locStreet = 'Connaught Place Area, New Delhi';
              } else if (lowerTitle.includes('rajasthan')) {
                locState = 'Rajasthan';
                locLocality = 'Jaipur';
                locPostal = '302001';
                locStreet = 'Main Board Office, Jaipur';
              } else if (lowerTitle.includes('mumbai') || lowerTitle.includes('maharashtra')) {
                locState = 'Maharashtra';
                locLocality = 'Mumbai';
                locPostal = '400001';
                locStreet = 'CST Area, Mumbai';
              }

              for (const [k, v] of specMap.entries()) {
                const cleanVal = v ? v.trim() : '';
                if (k.includes('job location') || k.includes('location') || k.includes('स्थान') || k.includes('जिला')) {
                  if (cleanVal && cleanVal !== 'India' && cleanVal !== 'IN' && cleanVal !== 'All India' && cleanVal !== '-' && cleanVal !== '—') {
                    locLocality = cleanVal;
                    locStreet = `Main Office, ${cleanVal}`;
                  }
                  break;
                }
              }
              for (const [k, v] of specMap.entries()) {
                const cleanVal = v ? v.trim() : '';
                if (k.includes('state') || k.includes('राज्य')) {
                  if (cleanVal && cleanVal !== 'India' && cleanVal !== '-' && cleanVal !== '—') {
                    locState = cleanVal;
                  }
                  break;
                }
              }

              // Extract Base Salary (approx)
              let salaryVal = null;
              for (const [k, v] of specMap.entries()) {
                if (
                  k.includes('salary') || k.includes('pay scale') || k.includes('pay') || 
                  k.includes('wage') || k.includes('वेतन') || k.includes('मानदेय') || 
                  k.includes('पैमाना') || k.includes('salary/pay scale')
                ) {
                  const numbers = v.replace(/,/g, '').match(/\d+/g);
                  if (numbers && numbers.length > 0) {
                    const parsedNum = parseInt(numbers[0], 10);
                    if (parsedNum > 1000) {
                      salaryVal = parsedNum;
                      break;
                    }
                  }
                }
              }
              const finalSalary = salaryVal || 18000;

              // Determine Employment Type
              let empType = 'FULL_TIME';
              if (lowerTitle.includes('apprentice') || lowerTitle.includes('contract') || lowerTitle.includes('temporary')) {
                empType = 'CONTRACT';
              }

              const jobPostingSchema = {
                '@context': 'https://schema.org',
                '@type': 'JobPosting',
                title: post.title,
                description: post.seoDescription || post.excerpt,
                datePosted: post.publishedAt || post.createdAt,
                validThrough: validThrough || new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
                employmentType: empType,
                hiringOrganization: {
                  '@type': 'Organization',
                  name: orgName,
                  sameAs: window.location.origin
                },
                jobLocation: {
                  '@type': 'Place',
                  address: {
                    '@type': 'PostalAddress',
                    streetAddress: locStreet,
                    addressLocality: locLocality,
                    addressRegion: locState,
                    postalCode: locPostal,
                    addressCountry: 'IN'
                  }
                },
                baseSalary: {
                  '@type': 'MonetaryAmount',
                  currency: 'INR',
                  value: {
                    '@type': 'QuantitativeValue',
                    value: finalSalary,
                    unitText: 'MONTH'
                  }
                }
              };
              schemas.push(jobPostingSchema);
            }

            const parsedFaqs = extractFaqs(post.content);
            if (parsedFaqs.length > 0) {
              schemas.push({
                '@context': 'https://schema.org',
                '@type': 'FAQPage',
                mainEntity: parsedFaqs
              });
            }
            return schemas;
          })()}
        />
      );
    })()}
      
      {/* 1. Clean Editorial Post Header */}
      <Container maxWidth="md" sx={{ pt: { xs: 2, md: 4 }, pb: 1 }}>
        <Box sx={{ mb: 2 }}>
          {/* Category & Badges */}
          <Box sx={{ display: 'flex', gap: 1, mb: 1.5, flexWrap: 'wrap', alignItems: 'center' }}>
            <Chip 
              label={post.category} 
              component={Link} 
              to={`/category/${catSlug(post.category)}`} 
              clickable 
              color="primary"
              variant="filled"
              sx={{ fontWeight: 700, borderRadius: '8px', fontSize: '0.82rem' }} 
            />
            {post.sponsored && (
              <Chip icon={<MonetizationOn />} label="Sponsored" size="small" color="warning" sx={{ fontWeight: 700 }} />
            )}
          </Box>

          {/* Clean Main Title */}
          <Typography 
            variant="h3" 
            component="h1" 
            sx={{ 
              fontWeight: 850, 
              color: 'text.primary', 
              fontSize: { xs: '1.45rem', sm: '1.85rem', md: '2.25rem' },
              lineHeight: 1.3,
              letterSpacing: '-0.02em',
              mb: 1.5
            }}
          >
            {post.title}
          </Typography>

          {/* Author & Meta Row */}
          <Box sx={{ display: 'flex', alignItems: 'center', gap: 1.5, color: 'text.secondary', fontSize: '0.85rem', flexWrap: 'wrap', mb: 2 }}>
            <Typography variant="body2" sx={{ fontWeight: 600, color: 'text.secondary' }}>
              📅 {new Date(post.publishedAt || post.createdAt).toLocaleDateString('hi-IN', { day: 'numeric', month: 'short', year: 'numeric' })}
            </Typography>
            <Typography variant="body2" sx={{ color: 'text.disabled' }}>•</Typography>
            <Typography variant="body2" sx={{ fontWeight: 600, color: 'text.secondary' }}>
              ⏱️ {post.readingTime || 5} min read
            </Typography>
            <Typography variant="body2" sx={{ color: 'text.disabled' }}>•</Typography>
            <Typography variant="body2" sx={{ fontWeight: 600, color: 'text.secondary' }}>
              👁️ {post.views || 0} views
            </Typography>
          </Box>

          {post.excerpt && (
            <Typography variant="h6" color="text.secondary" sx={{ mb: 2, fontStyle: 'italic', lineHeight: 1.6, fontSize: { xs: '0.98rem', md: '1.1rem' } }}>
              {post.excerpt}
            </Typography>
          )}

          {/* Quick Dates & Facts Summary Highlight Box: Dynamic based on Category */}
          {(() => {
            const catLower = (post.category || '').toLowerCase();
            const isSarkari = catLower.includes('sarkari') || catLower.includes('job') || catLower.includes('exam') || catLower.includes('admit') || catLower.includes('result') || catLower.includes('recruitment') || catLower.includes('vacancy') || catLower.includes('भर्ती');

            if (isSarkari) {
              return (
                <Paper
                  elevation={0}
                  sx={{
                    p: 2.2,
                    mb: 3,
                    borderRadius: '16px',
                    background: 'linear-gradient(135deg, #F8FAFC 0%, #EFF6FF 100%)',
                    border: '1.5px solid #CBD5E1',
                    boxShadow: '0 4px 16px rgba(0, 0, 0, 0.03)'
                  }}
                >
                  <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 1.5 }}>
                    <Box sx={{ bgcolor: '#2563EB', color: 'white', px: 1, py: 0.2, borderRadius: '6px', fontSize: '0.68rem', fontWeight: 900, letterSpacing: 0.5 }}>
                      QUICK HIGHLIGHTS
                    </Box>
                    <Typography variant="subtitle2" sx={{ fontWeight: 850, color: '#1E293B', fontSize: '0.85rem' }}>
                      💡 त्वरित महत्वपूर्ण तिथियां एवं अपडेट (Key Dates)
                    </Typography>
                  </Box>

                  <Grid container spacing={1.5}>
                    <Grid item xs={12} sm={6}>
                      <Box sx={{ p: 1.5, bgcolor: 'white', borderRadius: '10px', border: '1px solid #E2E8F0', height: '100%', display: 'flex', alignItems: 'center', gap: 1.2 }}>
                        <CalendarToday sx={{ color: '#2563EB', fontSize: '1.3rem' }} />
                        <Box>
                          <Typography variant="caption" sx={{ color: '#64748B', fontWeight: 700, textTransform: 'uppercase', letterSpacing: 0.5, fontSize: '0.62rem', display: 'block' }}>
                            📅 पोस्ट / विज्ञप्ति जारी तिथि (Post Date)
                          </Typography>
                          <Typography variant="body1" sx={{ fontWeight: 850, color: '#0F172A', fontSize: '0.92rem' }}>
                            {new Date(post.publishedAt || post.createdAt).toLocaleDateString('hi-IN', { day: 'numeric', month: 'long', year: 'numeric' })}
                          </Typography>
                        </Box>
                      </Box>
                    </Grid>

                    <Grid item xs={12} sm={6}>
                      <Box sx={{ p: 1.5, bgcolor: '#FEF2F2', borderRadius: '10px', border: '1px solid #FECACA', height: '100%', display: 'flex', alignItems: 'center', gap: 1.2 }}>
                        <AccessTime sx={{ color: '#DC2626', fontSize: '1.3rem' }} />
                        <Box>
                          <Typography variant="caption" sx={{ color: '#991B1B', fontWeight: 800, textTransform: 'uppercase', letterSpacing: 0.5, fontSize: '0.62rem', display: 'block' }}>
                            ⏳ आवेदन की अंतिम तिथि (Last Date)
                          </Typography>
                          <Typography variant="body1" sx={{ fontWeight: 850, color: '#DC2626', fontSize: '0.92rem' }}>
                            {post.lastDate || "आधिकारिक अधिसूचना देखें"}
                          </Typography>
                        </Box>
                      </Box>
                    </Grid>
                  </Grid>
                </Paper>
              );
            }

            return (
              <Paper
                elevation={0}
                sx={{
                  p: 2.2,
                  mb: 3,
                  borderRadius: '16px',
                  background: 'linear-gradient(135deg, #F8FAFC 0%, #F0FDF4 100%)',
                  border: '1.5px solid #CBD5E1',
                  boxShadow: '0 4px 16px rgba(0, 0, 0, 0.03)'
                }}
              >
                <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 1.5 }}>
                  <Box sx={{ bgcolor: '#10B981', color: 'white', px: 1, py: 0.2, borderRadius: '6px', fontSize: '0.68rem', fontWeight: 900, letterSpacing: 0.5 }}>
                    ARTICLE OVERVIEW
                  </Box>
                  <Typography variant="subtitle2" sx={{ fontWeight: 850, color: '#1E293B', fontSize: '0.85rem' }}>
                    💡 मुख्य जानकारी एवं गाइड हाइलाइट्स (Key Highlights)
                  </Typography>
                </Box>

                <Grid container spacing={1.5}>
                  <Grid item xs={12} sm={6}>
                    <Box sx={{ p: 1.5, bgcolor: 'white', borderRadius: '10px', border: '1px solid #E2E8F0', height: '100%', display: 'flex', alignItems: 'center', gap: 1.2 }}>
                      <CalendarToday sx={{ color: '#10B981', fontSize: '1.3rem' }} />
                      <Box>
                        <Typography variant="caption" sx={{ color: '#64748B', fontWeight: 700, textTransform: 'uppercase', letterSpacing: 0.5, fontSize: '0.62rem', display: 'block' }}>
                          📅 प्रकाशित तिथि (Published Date)
                        </Typography>
                        <Typography variant="body1" sx={{ fontWeight: 850, color: '#0F172A', fontSize: '0.92rem' }}>
                          {new Date(post.publishedAt || post.createdAt).toLocaleDateString('hi-IN', { day: 'numeric', month: 'long', year: 'numeric' })}
                        </Typography>
                      </Box>
                    </Box>
                  </Grid>

                  <Grid item xs={12} sm={6}>
                    <Box sx={{ p: 1.5, bgcolor: '#F0FDF4', borderRadius: '10px', border: '1px solid #BBF7D0', height: '100%', display: 'flex', alignItems: 'center', gap: 1.2 }}>
                      <AccessTime sx={{ color: '#059669', fontSize: '1.3rem' }} />
                      <Box>
                        <Typography variant="caption" sx={{ color: '#065F46', fontWeight: 800, textTransform: 'uppercase', letterSpacing: 0.5, fontSize: '0.62rem', display: 'block' }}>
                          ⏱️ पढ़ने का समय (Estimated Read Time)
                        </Typography>
                        <Typography variant="body1" sx={{ fontWeight: 850, color: '#059669', fontSize: '0.92rem' }}>
                          {post.readingTime || 5} मिनट (विस्तृत गाइड)
                        </Typography>
                      </Box>
                    </Box>
                  </Grid>
                </Grid>
              </Paper>
            );
          })()}

          {/* Dedicated Inline Share Box */}
          <PostInlineShare title={post.title} url={`${window.location.origin}${postUrl(post)}`} />
        </Box>

        {/* 2. Crisp, Uncropped Featured Image Box */}
        {heroImage && (
          <Box 
            sx={{ 
              width: '100%', 
              bgcolor: '#0f172a',
              borderRadius: { xs: '16px', md: '24px' },
              overflow: 'hidden',
              boxShadow: '0 12px 32px rgba(0, 0, 0, 0.12)',
              border: '1px solid rgba(0, 0, 0, 0.08)',
              mb: 3,
              display: 'flex',
              justifyContent: 'center',
              alignItems: 'center'
            }}
          >
            <Box
              component="img"
              src={heroImage}
              alt={post.title}
              loading="eager"
              fetchPriority="high"
              sx={{
                width: '100%',
                maxHeight: { xs: '380px', sm: '520px', md: '600px' },
                objectFit: 'contain',
                display: 'block'
              }}
            />
          </Box>
        )}
      </Container>

      <Container maxWidth="md" sx={{ pb: { xs: 2, md: 4 } }}>
         <Button 
            component={Link} 
            to="/blog" 
            color="primary" 
            sx={{ mb: 3, fontWeight: 600 }}
          >
            ← Back to blog
          </Button>

          {post.content && post.content.includes('<h') && (
            <TableOfContents content={post.content} />
          )}

          {post.rating && (
            <Box sx={{ mb: 3, display: 'flex', alignItems: 'center', gap: 1 }}>
              <Typography variant="body1" sx={{ fontWeight: 600 }}>Rating:</Typography>
              {'★'.repeat(Math.floor(post.rating))}{post.rating % 1 ? '½' : ''}
              <Typography variant="body2" color="text.secondary">({post.rating}/5)</Typography>
            </Box>
          )}

          {/* YouTube Video */}
          {post.videoUrl && (
            <Box sx={{ mb: 4, borderRadius: 3, overflow: 'hidden', aspectRatio: '16/9' }}>
              <iframe
                src={post.videoUrl.replace('watch?v=', 'embed/').split('&')[0]}
                title="YouTube video"
                width="100%"
                height="100%"
                style={{ border: 'none' }}
                allowFullScreen
              />
            </Box>
          )}

          {/* Content */}
          <Paper elevation={0} sx={{ p: { xs: 2, md: 4 }, mb: 4, bgcolor: 'background.paper' }}>
            <div 
              className="blog-content"
              onClick={handleContentClick}
              dangerouslySetInnerHTML={{ __html: post.content }} 
              style={{ lineHeight: 1.8, fontSize: '1.1rem', color: 'inherit' }}
            />
            <AdSlot format="incontent" style={{ mt: 4 }} />
          </Paper>

          {/* Post Bottom Action Buttons (PDF Summary & Telegram Join) */}
          {post.category === 'Sarkari Jobs & Exams' && (
            <Box sx={{ display: 'flex', flexDirection: { xs: 'column', sm: 'row' }, gap: 2, mb: 4, width: '100%' }}>
              {!post.disablePdfDownload && (
                <Button
                  variant="contained"
                  color="error"
                  disabled={pdfGenerating}
                  onClick={generateBrandedPDF}
                  startIcon={pdfGenerating ? <CircularProgress size={20} color="inherit" /> : <PictureAsPdf />}
                  sx={{
                    py: 1.2,
                    px: 3,
                    fontWeight: 700,
                    textTransform: 'none',
                    borderRadius: 2,
                    boxShadow: '0 4px 12px rgba(239, 68, 68, 0.2)',
                    '&:hover': {
                      bgcolor: '#dc2626',
                      boxShadow: '0 6px 16px rgba(239, 68, 68, 0.3)'
                    }
                  }}
                >
                  {pdfGenerating ? 'Generating PDF...' : 'Download Job Summary (PDF)'}
                </Button>
              )}
              
              <Button
                variant="contained"
                href="https://t.me/SarkariJob_DigitalHome"
                target="_blank"
                rel="noopener noreferrer"
                sx={{
                  py: 1.2,
                  px: 3,
                  fontWeight: 700,
                  textTransform: 'none',
                  borderRadius: 2,
                  bgcolor: '#0088cc',
                  boxShadow: '0 4px 12px rgba(0, 136, 204, 0.2)',
                  '&:hover': {
                    bgcolor: '#007bbb',
                    boxShadow: '0 6px 16px rgba(0, 136, 204, 0.3)'
                  }
                }}
              >
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg" style={{ marginRight: '8px' }}>
                  <path d="M12 2C6.48 2 2 6.48 2 12C2 17.52 6.48 22 12 22C17.52 22 22 17.52 22 12C22 6.48 17.52 2 12 2ZM16.84 9.1L15.22 16.74C15.1 17.29 14.77 17.42 14.31 17.16L11.84 15.34L10.65 16.49C10.52 16.62 10.41 16.73 10.16 16.73L10.34 14.18L14.98 9.98C15.18 9.8 14.94 9.7 14.67 9.88L8.94 13.49L6.47 12.71C5.93 12.54 5.92 12.17 6.58 11.91L16.23 8.19C16.68 8.02 17.07 8.29 16.84 9.1Z" fill="currentColor"/>
                </svg>
                Join Telegram
              </Button>

              <Button
                variant="contained"
                href={`https://api.whatsapp.com/send?text=${encodeURIComponent(`🚨 *${(post?.title || '').replace(/\s*\|\s*(Digital Home|Sarkari Result)\s*$/i, '')}*\n\n🎓 योग्यता व पूरी जानकारी यहाँ देखें 👇\n${post?.canonicalUrl || (typeof window !== 'undefined' ? window.location.href : 'https://www.digitalhomeblog.in')}\n\n(अपने दोस्तों और Study Groups में जरूर शेयर करें 🙏)`)}`}
                target="_blank"
                rel="noopener noreferrer"
                startIcon={<WhatsApp sx={{ fontSize: '20px !important' }} />}
                sx={{
                  py: 1.2,
                  px: 3,
                  fontWeight: 800,
                  textTransform: 'none',
                  borderRadius: 2,
                  bgcolor: '#25D366',
                  color: '#ffffff',
                  boxShadow: '0 4px 12px rgba(37, 211, 102, 0.3)',
                  '&:hover': {
                    bgcolor: '#1EBE5D',
                    boxShadow: '0 6px 16px rgba(37, 211, 102, 0.4)'
                  }
                }}
              >
                Share on WhatsApp 📲
              </Button>
            </Box>
          )}

        {/* Tags */}
        {post.tags?.length ? (
          <Box sx={{ mb: 3, display: 'flex', gap: 1, flexWrap: 'wrap' }}>
            {post.tags.map((tag) => (
              <Chip key={tag} label={`#${tag}`} size="small" component={Link} to={`/tags/${tag}`} rel="nofollow" clickable />
            ))}
          </Box>
        ) : null}

        {/* Affiliate Disclosure */}
        {post.affiliateDisclosure && (
          <Paper elevation={0} sx={{ p: 2.5, mb: 3, borderRadius: 3, bgcolor: 'warning.light', border: '1px solid', borderColor: 'warning.main', display: 'flex', gap: 1.5, alignItems: 'flex-start' }}>
            <Info color="warning" sx={{ mt: 0.2, flexShrink: 0 }} />
            <Typography variant="body2" color="text.secondary" sx={{ lineHeight: 1.6 }}>
              This post may contain affiliate links. If you make a purchase through these links, we may earn a small commission at no extra cost to you.
            </Typography>
          </Paper>
        )}

        {/* After-post Ad */}
        <AdSlot format="afterpost" style={{ mb: 3 }} />

        {/* Actions: Like + Share */}
        <Box sx={{ display: 'flex', gap: 2, mb: 4, alignItems: 'center', flexWrap: 'wrap' }}>
          <LikeButton slug={slug} initialLikes={post.likes || 0} />
          <SocialShare title={post.title} slug={slug} category={post.category} />
        </Box>

        <Divider sx={{ my: 4 }} />
        
        {/* Comments */}
        <CommentSection slug={slug} />

        {/* Author Bio */}
        <Paper elevation={0} sx={{ p: { xs: 2.5, md: 4 }, mt: 4, borderRadius: 3, border: '1px solid', borderColor: 'divider', display: 'flex', gap: { xs: 2, md: 3 }, alignItems: 'flex-start' }}>
          <Avatar sx={{ width: { xs: 44, md: 56 }, height: { xs: 44, md: 56 }, bgcolor: 'primary.main', fontSize: '1.25rem', fontWeight: 700, flexShrink: 0 }}>
            {post.author?.charAt(0) || 'H'}
          </Avatar>
          <Box sx={{ minWidth: 0 }}>
            <Typography variant="subtitle1" sx={{ fontWeight: 700 }}>{post.author || 'Harry Prince'}</Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5, lineHeight: 1.7 }}>
              Curious mind and lifelong learner sharing insights on technology, personal finance, career growth, 
              and the trends shaping our world. Every article is researched and written for smart readers like you.
            </Typography>
          </Box>
        </Paper>
      </Container>

      {/* Related Posts */}
      {post.relatedPosts?.length > 0 && (
        <Box sx={{ bgcolor: 'grey.50', py: 6 }}>
          <Container maxWidth="lg">
            <Typography variant="h4" gutterBottom sx={{ fontWeight: 700, mb: 4 }}>Related Posts</Typography>
            <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, 1fr)', md: 'repeat(3, 1fr)' }, gap: '20px' }}>
              {post.relatedPosts.map((item) => (
                <Box key={item._id} sx={{ display: 'flex' }}>
                  <PostCard post={item} />
                </Box>
              ))}
            </Box>
          </Container>
        </Box>
      )}

      {/* Interstitial Redirect Modal for Telegram */}
      <TelegramRedirectModal 
        open={redirectModalOpen} 
        onClose={() => setRedirectModalOpen(false)} 
        targetUrl={pendingRedirectUrl} 
      />

      {/* Floating High-Converting WhatsApp Channel Join Banner */}
      <WhatsappChannelBanner />
    </Layout>
  );
}
