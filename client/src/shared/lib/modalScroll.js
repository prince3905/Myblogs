/**
 * Shared native-scroll configuration for MUI Dialog modals.
 * Uses MUI `scroll="body"` so the outer full-viewport container handles native
 * hardware-accelerated momentum scrolling on iOS, Android, and desktop without
 * flex/100dvh resize stutter or nested scroll traps.
 */

export const MODAL_DIALOG_SCROLL_PROPS = {
  scroll: 'body',
  sx: {
    '& .MuiDialog-container': {
      WebkitOverflowScrolling: 'touch',
      touchAction: 'pan-y',
      overscrollBehavior: 'contain',
    },
  },
};

export const MODAL_PAPER_SCROLL_SX = {
  margin: { xs: '10px auto', sm: '24px auto' },
  width: { xs: 'calc(100% - 16px)', sm: 'calc(100% - 48px)' },
  maxWidth: '900px',
  height: 'auto',
  maxHeight: 'none !important',
  display: 'block !important',
  overflow: 'visible !important',
  position: 'relative',
};

export const MODAL_CONTENT_SCROLL_SX = {
  overflow: 'visible !important',
  overflowY: 'visible !important',
  overflowX: 'hidden !important',
  touchAction: 'pan-y',
};

export function getModalHeaderScrollProps() {
  return {};
}
