/**
 * Design preview renders page views with fictional fixture data so the UI can be reviewed without a
 * database or sign-in. It exists only in `next dev` with DESIGN_PREVIEW=1; production builds 404.
 */
export function isDesignPreviewEnabled(): boolean {
  return process.env.NODE_ENV === 'development' && process.env.DESIGN_PREVIEW === '1'
}

export const DESIGN_PREVIEW_PATH = '/dev/preview'
