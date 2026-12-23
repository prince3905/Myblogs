import { useMemo, useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { Container, Typography, TextField, Select, MenuItem, FormControl, InputLabel, Box, CircularProgress, Alert, Button, Paper, useTheme, Chip, Divider, Grid, Collapse, Pagination } from '@mui/material';
import Layout from '../components/Layout';
import PostCard from '../components/PostCard';
import Seo from '../components/Seo';
import { usePosts } from '../../../hooks/usePosts';
import { useCategories } from '../../../hooks/useCategories';
import { postUrl } from '../../../shared/lib/category';
import { DatePicker } from '@mui/x-date-pickers/DatePicker';
import { LocalizationProvider } from '@mui/x-date-pickers/LocalizationProvider';
import { AdapterDateFns } from '@mui/x-date-pickers/AdapterDateFns';
import CalendarToday from '@mui/icons-material/CalendarToday';
import TrendingUp from '@mui/icons-material/TrendingUp';
import Mail from '@mui/icons-material/Mail';
import FilterList from '@mui/icons-material/FilterList';
import SearchIcon from '@mui/icons-material/Search';
import ResetIcon from '@mui/icons-material/RestartAlt';
import AdSlot from '../../../components/AdSlot';

const CATEGORY_ICONS = {
  'Sarkari Jobs & Exams': '🏛️',
  'AI & Web Tools': '🤖',
  'Tech & Tutorials': '💻',
  'Health & Wellness': '🌿',
  'Finance & Business': '💰',
  'News & Trends': '📰',
  'Technology': '⚡'
};

const DEFAULT_CATEGORIES = [
  'Sarkari Jobs & Exams',
  'AI & Web Tools',
  'Tech & Tutorials',
  'Health & Wellness',
  'Finance & Business',
  'News & Trends'
];

export default function BlogListPage() {
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [category, setCategory] = useState('');
  const [tags, setTags] = useState('');
  const [dateFrom, setDateFrom] = useState(null);
  const [dateTo, setDateTo] = useState(null);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [sortOption, setSortOption] = useState('date-desc');

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchQuery.trim());
    }, 300);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  const [sortBy, order] = useMemo(() => {
    const parts = sortOption.split('-');
    return [parts[0], parts[1]];
  }, [sortOption]);
  
  const { posts, loading: postsLoading, error: postsError, total, page, pages, setPage } = usePosts({ search: debouncedSearch, category, tags, dateFrom, dateTo, sortBy, order, limit: 9 });
  const { categories } = useCategories();
  const theme = useTheme();

  const allCategories = useMemo(() => {
    return Array.isArray(categories) && categories.length > 0 ? categories : DEFAULT_CATEGORIES;
  }, [categories]);

  const resultText = useMemo(() => `${total} article${total === 1 ? '' : 's'} found`, [total]);

  return (
    <Layout>
      <Seo 
        title="All Insights & Articles | Digital Home" 
        description="Browse our latest Sarkari jobs, admit cards, tech guides, and health articles." 
      />
      
      <Box sx={{ pt: { xs: 2, md: 3 }, pb: { xs: 4, md: 6 } }}>
        <Container maxWidth="xl">
          {/* Header Title Section */}
          <Box sx={{ mb: 3, textAlign: 'center' }}>
            <Typography variant="overline" sx={{ color: 'primary.main', fontWeight: 800, letterSpacing: 1.5, fontSize: '0.65rem' }}>
              Comprehensive Knowledge Base
            </Typography>
            <Typography 
              variant="h4" 
              component="h1"
              sx={{ 
                fontWeight: 800, 
                mt: 0.5, 
                letterSpacing: '-0.02em', 
                color: '#111827', 
                fontSize: { xs: '1.35rem', md: '1.65rem' } 
              }}
            >
              All Articles & Insights 🚀
            </Typography>
            <Typography 
              variant="body2" 
              color="text.secondary" 
              sx={{ mt: 0.5, maxWidth: 600, mx: 'auto', fontSize: '0.82rem' }}
            >
              Browse, search, and filter latest Sarkari Jobs, Admit Cards, Results, Tech Guides, and Health Updates.
            </Typography>
          </Box>

          {/* Sleek Centered 30px Pill Search & Filter Bar matching Live Job Alerts */}
          <Paper 
            elevation={0} 
            id="search-filter-section"
            sx={{ 
              p: 1.5, 
              borderRadius: '30px', 
              border: '1px solid #ECECEC', 
              bgcolor: 'background.paper',
              boxShadow: '0 8px 30px rgba(0,0,0,0.03)',
              mb: 4,
              display: 'flex',
              flexDirection: { xs: 'column', sm: 'row' },
              gap: 1.5,
              alignItems: 'center',
              maxWidth: '960px',
              mx: 'auto'
            }}
          >
            <TextField
              fullWidth
              placeholder="Search articles by Keyword, Title, Topic..."
              size="small"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              InputProps={{
                startAdornment: (
                  <SearchIcon sx={{ color: '#9CA3AF', mr: 1, fontSize: '1.2rem' }} />
                )
              }}
              sx={{
                flex: 2,
                '& .MuiOutlinedInput-root': {
                  borderRadius: '30px',
                  bgcolor: '#F9FAFB',
                  pl: 2,
                  '& fieldset': { borderColor: '#E5E7EB' },
                  '&:hover fieldset': { borderColor: '#CBD5E1' },
                  '&.Mui-focused fieldset': { borderColor: 'primary.main' }
                }
              }}
            />

            <FormControl sx={{ flex: 1.2, minWidth: { xs: '100%', sm: 180 } }} size="small">
              <Select
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                displayEmpty
                renderValue={(selected) => {
                  if (!selected) {
                    return (
                      <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, color: '#9CA3AF', fontSize: '0.85rem' }}>
                        <FilterList sx={{ fontSize: 16 }} /> Filter Category
                      </Box>
                    );
                  }
                  return (
                    <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, fontWeight: 700, fontSize: '0.85rem', color: 'primary.main' }}>
                       <FilterList sx={{ fontSize: 16 }} /> {selected}
                    </Box>
                  );
                }}
                sx={{ 
                  borderRadius: '30px', 
                  bgcolor: '#F9FAFB',
                  '& .MuiOutlinedInput-notchedOutline': { borderColor: '#E5E7EB' },
                  '&:hover .MuiOutlinedInput-notchedOutline': { borderColor: '#CBD5E1' },
                  '&.Mui-focused .MuiOutlinedInput-notchedOutline': { borderColor: 'primary.main' }
                }}
              >
                <MenuItem value="">All Categories</MenuItem>
                {categories.map((item) => (
                  <MenuItem key={item} value={item}>{item}</MenuItem>
                ))}
              </Select>
            </FormControl>

            <FormControl sx={{ flex: 1, minWidth: { xs: '100%', sm: 150 } }} size="small">
              <Select
                value={sortOption}
                onChange={(e) => setSortOption(e.target.value)}
                sx={{ 
                  borderRadius: '30px', 
                  bgcolor: '#F9FAFB',
                  fontWeight: 600,
                  fontSize: '0.85rem',
                  '& .MuiOutlinedInput-notchedOutline': { borderColor: '#E5E7EB' },
                  '&:hover .MuiOutlinedInput-notchedOutline': { borderColor: '#CBD5E1' },
                  '&.Mui-focused .MuiOutlinedInput-notchedOutline': { borderColor: 'primary.main' }
                }}
              >
                <MenuItem value="date-desc">Newest First</MenuItem>
                <MenuItem value="date-asc">Oldest First</MenuItem>
                <MenuItem value="views-desc">Most Views</MenuItem>
                <MenuItem value="title-asc">Title (A-Z)</MenuItem>
                <MenuItem value="title-desc">Title (Z-A)</MenuItem>
              </Select>
            </FormControl>

            <Button
              variant={showAdvanced ? "contained" : "outlined"}
              size="small"
              onClick={() => setShowAdvanced(!showAdvanced)}
              startIcon={<FilterList />}
              sx={{ 
                borderRadius: '30px',
                height: 40,
                px: 2,
                fontSize: '0.8rem',
                whiteSpace: 'nowrap',
                width: { xs: '100%', sm: 'auto' }
              }}
            >
              More
            </Button>

            {(searchQuery || category || tags || dateFrom || dateTo) && (
              <Button
                variant="outlined"
                color="primary"
                onClick={() => {
                  setSearchQuery('');
                  setCategory('');
                  setTags('');
                  setDateFrom(null);
                  setDateTo(null);
                }}
                startIcon={<ResetIcon />}
                sx={{ 
                  borderRadius: '30px', 
                  fontWeight: 700, 
                  textTransform: 'none', 
                  py: 0.8, 
                  px: 2.5, 
                  fontSize: '0.8rem',
                  whiteSpace: 'nowrap',
                  width: { xs: '100%', sm: 'auto' }
                }}
              >
                Reset
              </Button>
            )}
          </Paper>

          <Collapse in={showAdvanced} timeout="auto" unmountOnExit>
            <Box sx={{ mt: 2, pt: 2, borderTop: '1px solid', borderColor: 'divider' }}>
              <Box sx={{ display: 'flex', gap: 1.5, mb: 2, flexWrap: 'wrap', alignItems: 'flex-end' }}>
                <TextField
                  fullWidth
                  size="small"
                  label="Tags (comma-separated)"
                  value={tags}
                  onChange={(e) => setTags(e.target.value)}
                  sx={{ 
                    flex: '1 1 100%',
                    '& .MuiOutlinedInput-root': {
                      borderRadius: '10px',
                    }
                  }}
                />
              </Box>

              <LocalizationProvider dateAdapter={AdapterDateFns}>
                <Box sx={{ display: 'flex', gap: 1.5, flexWrap: 'wrap' }}>
                  <DatePicker
                    label="From Date"
                    value={dateFrom}
                    onChange={(newValue) => setDateFrom(newValue ? newValue : null)}
                    slots={{
                      openPickerIcon: CalendarToday,
                    }}
                    slotProps={{
                      textField: {
                        fullWidth: true,
                        size: "small",
                        sx: { 
                          flex: { xs: '1 1 100%', sm: '1 1 calc(50% - 8px)' },
                          minWidth: { xs: '100%', sm: 160 },
                          '& .MuiOutlinedInput-root': {
                            borderRadius: '10px',
                          }
                        }
                      },
                      openPickerButton: {
                        size: "small",
                        sx: { mr: 0.5 }
                      }
                    }}
                  />
                  <DatePicker
                    label="To Date"
                    value={dateTo}
                    onChange={(newValue) => setDateTo(newValue ? newValue : null)}
                    slots={{
                      openPickerIcon: CalendarToday,
                    }}
                    slotProps={{
                      textField: {
                        fullWidth: true,
                        size: "small",
                        sx: { 
                          flex: { xs: '1 1 100%', sm: '1 1 calc(50% - 8px)' },
                          minWidth: { xs: '100%', sm: 160 },
                          '& .MuiOutlinedInput-root': {
                            borderRadius: '10px',
                          }
                        }
                      },
                      openPickerButton: {
                        size: "small",
                        sx: { mr: 0.5 }
                      }
                    }}
                  />
                </Box>
              </LocalizationProvider>
            </Box>
          </Collapse>

      {/* Main Content + Sidebar */}
      <Box sx={{ mt: 2 }}>
        {/* Interactive Category Switcher Strip */}
        <Box sx={{ mb: 3.5 }}>
          <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mb: 1.2 }}>
            <Typography variant="caption" sx={{ fontWeight: 700, color: 'text.secondary', textTransform: 'uppercase', letterSpacing: 1 }}>
              Quick Filter by Category (श्रेणी चुनें):
            </Typography>
            {category && (
              <Button 
                size="small" 
                onClick={() => { setCategory(''); setPage(1); }}
                sx={{ textTransform: 'none', fontWeight: 600, fontSize: '0.78rem', p: 0 }}
              >
                Clear filter ✕
              </Button>
            )}
          </Box>
          <Box
            sx={{
              display: 'flex',
              gap: 1,
              overflowX: 'auto',
              py: 0.5,
              scrollbarWidth: 'none',
              '&::-webkit-scrollbar': { display: 'none' }
            }}
          >
            {/* All Articles pill */}
            <Chip
              label="✨ All Articles"
              clickable
              onClick={() => {
                setCategory('');
                setPage(1);
              }}
              sx={{
                fontWeight: !category ? 800 : 600,
                px: 1.5,
                py: 2.2,
                borderRadius: '20px',
                fontSize: '0.84rem',
                bgcolor: !category ? '#4F46E5' : '#FFFFFF',
                color: !category ? '#FFFFFF' : '#374151',
                border: !category ? '1px solid #4338CA' : '1px solid #E5E7EB',
                boxShadow: !category ? '0 4px 14px rgba(79, 70, 229, 0.35)' : 'none',
                transition: 'all 0.2s',
                '&:hover': {
                  bgcolor: !category ? '#4338CA' : '#F3F4F6',
                  transform: 'translateY(-1px)'
                }
              }}
            />

            {allCategories.map((cat) => {
              const isCurrent = category.toLowerCase() === cat.toLowerCase();
              return (
                <Chip
                  key={cat}
                  label={`${CATEGORY_ICONS[cat] || '📌'} ${cat}`}
                  clickable
                  onClick={() => {
                    setCategory(isCurrent ? '' : cat);
                    setPage(1);
                  }}
                  sx={{
                    fontWeight: isCurrent ? 800 : 600,
                    px: 1.5,
                    py: 2.2,
                    borderRadius: '20px',
                    fontSize: '0.84rem',
                    bgcolor: isCurrent ? '#4F46E5' : '#FFFFFF',
                    color: isCurrent ? '#FFFFFF' : '#374151',
                    border: isCurrent ? '1px solid #4338CA' : '1px solid #E5E7EB',
                    boxShadow: isCurrent ? '0 4px 14px rgba(79, 70, 229, 0.35)' : 'none',
                    transition: 'all 0.2s',
                    '&:hover': {
                      bgcolor: isCurrent ? '#4338CA' : '#F3F4F6',
                      transform: 'translateY(-1px)'
                    }
                  }}
                />
              );
            })}
          </Box>
        </Box>

        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: '2.1fr 0.9fr' }, gap: '24px' }}>
          {/* Left: Posts */}
          <Box sx={{ minWidth: 0 }}>
            {postsLoading ? (
              <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, 1fr)', md: 'repeat(2, 1fr)', xl: 'repeat(3, 1fr)' }, gap: '20px' }}>
                {[1, 2, 3, 4, 5, 6].map((n) => (
                  <Box key={n} sx={{ bgcolor: '#FFFFFF', borderRadius: '16px', border: '1px solid #E2E8F0', overflow: 'hidden' }}>
                    <Box className="dh-shimmer" sx={{ width: '100%', height: 150 }} />
                    <Box sx={{ p: 2 }}>
                      <Box className="dh-shimmer" sx={{ width: '38%', height: 12, borderRadius: '6px', mb: 1.2 }} />
                      <Box className="dh-shimmer" sx={{ width: '92%', height: 17, borderRadius: '6px', mb: 0.9 }} />
                      <Box className="dh-shimmer" sx={{ width: '72%', height: 14, borderRadius: '6px' }} />
                    </Box>
                  </Box>
                ))}
              </Box>
            ) : postsError ? (
              <Alert severity="error" sx={{ mb: 2 }}>{postsError}</Alert>
            ) : (
              <>
                <Typography variant="body2" color="#6B7280" sx={{ mb: 2, fontWeight: 500 }}>
                  {resultText}
                </Typography>
                
                <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, 1fr)', md: 'repeat(2, 1fr)', xl: 'repeat(3, 1fr)' }, gap: '20px' }}>
                  {posts.map((post, idx) => (
                    <Box key={post._id} sx={{ display: 'flex', minWidth: 0, width: '100%', overflow: 'hidden' }}>
                      <PostCard post={post} index={idx} />
                    </Box>
                  ))}
                </Box>

                {pages > 1 && (
                  <Box sx={{ display: 'flex', justifyContent: 'center', mt: 5, mb: 3 }}>
                    <Pagination
                      count={pages}
                      page={page}
                      onChange={(e, value) => {
                        setPage(value);
                        window.scrollTo({ top: 0, behavior: 'smooth' });
                      }}
                      color="primary"
                      size="medium"
                      shape="rounded"
                      showFirstButton
                      showLastButton
                      sx={{
                        '& .MuiPaginationItem-root': {
                          fontWeight: 700,
                          borderRadius: '10px'
                        }
                      }}
                    />
                  </Box>
                )}
              </>
            )}
          </Box>

          {/* Right: Sidebar */}
          <Box sx={{ display: 'flex', flexDirection: 'column', gap: 2, width: '100%', maxWidth: '100%', boxSizing: 'border-box', overflow: 'hidden' }}>
            {/* Search Box */}
            <Paper
              elevation={0}
              sx={{
                p: 2,
                borderRadius: 3,
                bgcolor: 'background.paper',
                border: '1px solid #F2F2F2',
                width: '100%',
                maxWidth: '100%',
                boxSizing: 'border-box',
                overflow: 'hidden'
              }}
            >
              <TextField
                fullWidth
                size="small"
                placeholder="Search insights..."
                onClick={() => window.location.href = '/search'}
                sx={{
                  '& .MuiOutlinedInput-root': {
                    borderRadius: 3,
                    bgcolor: '#F9FAFB',
                    '& fieldset': { borderColor: '#ECECEC' },
                    height: 44,
                    cursor: 'pointer',
                  }
                }}
                InputProps={{ readOnly: true }}
              />
            </Paper>

            {/* Trending Topics */}
            <Paper
              elevation={0}
              sx={{
                p: 2,
                borderRadius: 3,
                bgcolor: 'background.paper',
                border: '1px solid #F2F2F2',
                width: '100%',
                maxWidth: '100%',
                boxSizing: 'border-box',
                overflow: 'hidden'
              }}
            >
              <Typography variant="subtitle2" sx={{ fontWeight: 700, mb: 1.5, color: '#111827' }}>
                <TrendingUp sx={{ mr: 1, fontSize: 20, color: '#4F46E5' }} />
                Trending Topics
              </Typography>
              <Box sx={{ display: 'flex', flexWrap: 'wrap', gap: 1 }}>
                {['AI Strategy', 'Web Development', 'MERN Stack', 'UI/UX Design', 'SEO Optimization'].map((topic) => (
                  <Chip 
                    key={topic}
                    label={topic}
                    size="small"
                    sx={{ 
                      bgcolor: '#F8F8F8',
                      color: '#4B5563',
                      borderRadius: '9999px',
                      fontSize: '0.8rem',
                      fontWeight: 500,
                      px: 1.5,
                      py: 0.5,
                    }}
                  />
                ))}
              </Box>
            </Paper>

            {/* Trending Blogs */}
            <Paper
              elevation={0}
              sx={{
                p: 2,
                borderRadius: 3,
                bgcolor: 'background.paper',
                border: '1px solid #F2F2F2',
                width: '100%',
                maxWidth: '100%',
                boxSizing: 'border-box',
                overflow: 'hidden'
              }}
            >
              <Typography variant="subtitle2" sx={{ fontWeight: 700, mb: 1.5, color: '#111827' }}>
                📈 Trending Blogs
              </Typography>
              <Box sx={{ display: 'flex', flexDirection: 'column', gap: 1 }}>
                {posts.slice(0, 5).map((post) => (
                  <Link
                    key={post._id}
                    to={postUrl(post)}
                    style={{ textDecoration: 'none' }}
                  >
                    <Typography
                      variant="body2"
                      sx={{
                        color: '#4B5563',
                        fontWeight: 500,
                        fontSize: '0.85rem',
                        lineHeight: 1.4,
                        transition: 'color 0.2s',
                        '&:hover': { color: '#4F46E5' },
                      }}
                    >
                      {post.title}
                    </Typography>
                  </Link>
                ))}
                {posts.length === 0 && (
                  <Typography variant="caption" sx={{ color: '#9CA3AF' }}>
                    No posts yet
                  </Typography>
                )}
              </Box>
            </Paper>

            {/* Ad Slot */}
            <AdSlot format="sidebar" />

          </Box>
        </Box>
      </Box>
    </Container>
  </Box>
</Layout>
  );
}
