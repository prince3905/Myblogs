import { useParams, Link } from 'react-router-dom';
import { useMemo, useState } from 'react';
import { Container, Typography, Box, Chip, CircularProgress, Alert, Button, FormControl, InputLabel, Select, MenuItem, Paper, Pagination } from '@mui/material';
import Layout from '../components/Layout';
import PostCard from '../components/PostCard';
import Seo from '../components/Seo';
import AdSlot from '../../../components/AdSlot';
import { usePosts } from '../../../hooks/usePosts';

export default function TagPage() {
  const { tag } = useParams();
  const [sortOption, setSortOption] = useState('date-desc');
  
  const [sortBy, order] = useMemo(() => {
    const parts = sortOption.split('-');
    return [parts[0], parts[1]];
  }, [sortOption]);

  const { posts, loading, error, total, page, pages, setPage } = usePosts({ 
    tags: tag, 
    sortBy, 
    order, 
    limit: 12 
  });

  return (
    <Layout>
      <Seo title={`#${tag} — Digital Home`} description={`Browse all posts tagged with #${tag}.`} noindex={true} />

      <Box sx={{ pt: { xs: 4, md: 6 }, pb: { xs: 8, md: 12 } }}>
        {/* Header Section */}
        <Paper elevation={0} sx={{ p: { xs: 3, md: 4 }, mb: 4, borderRadius: '24px', bgcolor: '#F9FAFB', border: '1px solid #E5E7EB' }}>
          <Box sx={{ display: 'flex', flexDirection: { xs: 'column', md: 'row' }, justifyContent: 'space-between', alignItems: { xs: 'flex-start', md: 'center' }, gap: 2 }}>
            <Box>
              <Typography variant="overline" sx={{ color: 'primary.main', fontWeight: 700, letterSpacing: 2 }}>
                Browse by Tag
              </Typography>
              <Box sx={{ mt: 1, display: 'flex', alignItems: 'center', gap: 1.5, flexWrap: 'wrap' }}>
                <h1 style={{ margin: 0, fontSize: 'inherit', fontWeight: 'inherit', display: 'inline-flex' }}>
                  <Chip label={`#${tag}`} size="large" sx={{ fontWeight: 800, fontSize: '1.25rem', px: 1.5, py: 2.5, borderRadius: '12px', bgcolor: 'primary.main', color: 'white' }} />
                </h1>
                <Typography variant="body2" color="text.secondary">
                  {loading ? 'Loading...' : `${total} article${total !== 1 ? 's' : ''} found`}
                </Typography>
              </Box>
            </Box>

            <FormControl 
              size="small" 
              sx={{ 
                minWidth: 180,
                alignSelf: { xs: 'stretch', md: 'auto' },
                '& .MuiOutlinedInput-root': {
                  borderRadius: '12px',
                  bgcolor: 'background.paper'
                }
              }}
            >
              <InputLabel>Sort By</InputLabel>
              <Select
                value={sortOption}
                label="Sort By"
                onChange={(e) => setSortOption(e.target.value)}
              >
                <MenuItem value="date-desc">Newest First</MenuItem>
                <MenuItem value="date-asc">Oldest First</MenuItem>
                <MenuItem value="views-desc">Most Views</MenuItem>
                <MenuItem value="title-asc">Title (A-Z)</MenuItem>
                <MenuItem value="title-desc">Title (Z-A)</MenuItem>
              </Select>
            </FormControl>
          </Box>
        </Paper>

        {loading ? (
          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, 1fr)', md: 'repeat(3, 1fr)' }, gap: '24px', mb: 4 }}>
            {[1, 2, 3, 4, 5, 6].map((n) => (
              <Box key={n} sx={{ bgcolor: '#FFFFFF', borderRadius: '16px', border: '1px solid #E2E8F0', overflow: 'hidden' }}>
                <Box className="dh-shimmer" sx={{ width: '100%', height: 160 }} />
                <Box sx={{ p: 2 }}>
                  <Box className="dh-shimmer" sx={{ width: '36%', height: 12, borderRadius: '6px', mb: 1.2 }} />
                  <Box className="dh-shimmer" sx={{ width: '90%', height: 17, borderRadius: '6px', mb: 0.9 }} />
                  <Box className="dh-shimmer" sx={{ width: '68%', height: 14, borderRadius: '6px' }} />
                </Box>
              </Box>
            ))}
          </Box>
        ) : error ? (
          <Alert severity="error" sx={{ maxWidth: 400, mx: 'auto' }}>{error}</Alert>
        ) : posts.length === 0 ? (
          <Box sx={{ textAlign: 'center', py: 8 }}>
            <Typography variant="h6" color="text.secondary">No posts found with this tag</Typography>
            <Button component={Link} to="/blog" variant="outlined" sx={{ mt: 2, fontWeight: 600 }}>Browse all posts</Button>
          </Box>
        ) : (
          <>
            <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, 1fr)', md: 'repeat(3, 1fr)' }, gap: '24px', mb: 4 }}>
              {posts.map((post, idx) => (
                <Box key={post._id} sx={{ display: 'flex' }}>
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

            <AdSlot format="afterpost" style={{ my: 4 }} />
          </>
        )}
      </Box>
    </Layout>
  );
}
