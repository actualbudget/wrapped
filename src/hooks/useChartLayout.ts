import { useIsMobile } from './useIsMobile';

interface ChartMargin {
  top?: number;
  right?: number;
  bottom?: number;
  left?: number;
}

const MOBILE_MAX_HEIGHT = 320;

/**
 * Chart sizing that adapts to phone screens: shorter charts so the stats below stay within
 * reach, and tight margins so the plot uses the full width.
 */
export function useChartLayout() {
  const isMobile = useIsMobile();

  return {
    isMobile,
    /** Chart height: the desktop height, capped on phones */
    height: (desktop: number) => (isMobile ? Math.min(desktop, MOBILE_MAX_HEIGHT) : desktop),
    /** Chart margin: the desktop margin, with the side gutters trimmed on phones */
    margin: (desktop: ChartMargin): ChartMargin =>
      isMobile
        ? {
            top: Math.min(desktop.top ?? 0, 10),
            right: Math.min(desktop.right ?? 0, 12),
            bottom: desktop.bottom ?? 0,
            left: 0,
          }
        : desktop,
    /** Pie radius: the desktop radius, shrunk to fit a phone-width card */
    radius: (desktop: number) => (isMobile ? Math.min(desktop, 90) : desktop),
  };
}
