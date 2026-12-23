/**
 * Shared scroll helpers for MUI Dialog modals.
 * Keeps DialogPaper non-scrolling with a definite height and confines vertical
 * scrolling cleanly inside DialogContent (`minHeight: 0`, `overflowY: auto`)
 * so mobile touch, iOS Safari, and desktop wheel/trackpad always scroll smoothly.
 */

export const MODAL_PAPER_SCROLL_SX = {
  height: { xs: 'calc(100dvh - 16px)', sm: 'min(90dvh, 880px)' },
  maxHeight: { xs: 'calc(100dvh - 16px)', sm: 'calc(100dvh - 40px)' },
  display: 'flex',
  flexDirection: 'column',
  overflow: 'hidden !important',
  position: 'relative',
};

export const MODAL_CONTENT_SCROLL_SX = {
  flex: '1 1 0%',
  minHeight: 0,
  overflowY: 'auto !important',
  overflowX: 'hidden',
  WebkitOverflowScrolling: 'touch',
  touchAction: 'pan-y',
  overscrollBehavior: 'contain',
  '&::-webkit-scrollbar': { width: '7px' },
  '&::-webkit-scrollbar-track': { background: 'rgba(15, 23, 42, 0.6)' },
  '&::-webkit-scrollbar-thumb': { background: '#334155', borderRadius: '4px' },
  '&::-webkit-scrollbar-thumb:hover': { background: '#475569' },
};

export function getModalHeaderScrollProps(contentId) {
  return {
    onWheel: (e) => {
      const el = document.getElementById(contentId);
      if (el) {
        el.scrollTop += e.deltaY;
      }
    },
    onTouchStart: (e) => {
      if (e.touches && e.touches[0]) {
        e.currentTarget._touchStartY = e.touches[0].clientY;
      }
    },
    onTouchMove: (e) => {
      const el = document.getElementById(contentId);
      if (el && e.touches && e.touches[0] && e.currentTarget._touchStartY !== undefined) {
        const delta = e.currentTarget._touchStartY - e.touches[0].clientY;
        el.scrollTop += delta;
        e.currentTarget._touchStartY = e.touches[0].clientY;
      }
    },
  };
}
