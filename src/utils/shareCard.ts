import type { WrappedData } from '../types';

export const SHARE_CARD_WIDTH = 1080;
export const SHARE_CARD_HEIGHT = 1350;

const FONT_FAMILY =
  "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif";

interface ShareCardStat {
  label: string;
  value: string;
  tone?: 'positive' | 'negative';
}

interface ShareCardCategory {
  name: string;
  /** Share of the listed categories' largest amount, 0-1, used for the bar length */
  barFraction: number;
  /** Share of total spending, e.g. "24%" */
  percentage: string;
  /** Formatted amount, omitted when amounts are hidden */
  amount?: string;
}

export interface ShareCardModel {
  year: number;
  hero: { value: string; label: string };
  personality?: string; // Spending personality, shown under the year
  moneyStats: ShareCardStat[]; // empty when amounts are hidden
  funStats: ShareCardStat[];
  topCategories: ShareCardCategory[];
  footer: string;
}

interface ShareCardOptions {
  hideAmounts?: boolean;
}

function formatMoney(amount: number, currencySymbol: string): string {
  const rounded = Math.round(Math.abs(amount)).toLocaleString('en-US');
  return `${amount < 0 ? '-' : ''}${currencySymbol}${rounded}`;
}

function plural(count: number, noun: string): string {
  return `${count.toLocaleString('en-US')} ${noun}${count === 1 ? '' : 's'}`;
}

/**
 * Pick what goes on the shareable summary card. Kept separate from drawing so the content
 * can be tested without a canvas. With `hideAmounts`, nothing that reveals a sum of money
 * is included: only rates, shares, counts and names.
 */
export function buildShareCardModel(
  data: WrappedData,
  { hideAmounts = false }: ShareCardOptions = {},
): ShareCardModel {
  const symbol = data.currencySymbol || '$';
  const transactionCount = data.transactionStats.totalCount;

  const hero =
    data.totalIncome > 0
      ? {
          value: `${data.savingsRate >= 0 ? '+' : ''}${data.savingsRate.toFixed(1)}%`,
          label: 'savings rate',
        }
      : { value: transactionCount.toLocaleString('en-US'), label: 'transactions tracked' };

  const moneyStats: ShareCardStat[] = hideAmounts
    ? []
    : [
        { label: 'Income', value: formatMoney(data.totalIncome, symbol) },
        { label: 'Spent', value: formatMoney(data.totalExpenses, symbol) },
        {
          label: data.netSavings >= 0 ? 'Saved' : 'Overspent',
          value: formatMoney(Math.abs(data.netSavings), symbol),
          tone: data.netSavings >= 0 ? 'positive' : 'negative',
        },
      ];

  const funStats: ShareCardStat[] = [];
  if (data.totalIncome > 0) {
    funStats.push({ label: 'Transactions', value: transactionCount.toLocaleString('en-US') });
  }
  const biggestMonth = data.topMonths.find(m => m.spending > 0);
  if (biggestMonth) {
    funStats.push({ label: 'Biggest month', value: biggestMonth.month });
  }
  const noSpendStreak = data.spendingStreaks.longestNoSpendingStreak.days;
  if (noSpendStreak > 0) {
    funStats.push({ label: 'No-spend streak', value: plural(noSpendStreak, 'day') });
  }
  // The payee paid most often, leaving out transfers and unnamed payees
  const favouritePayee = [...(data.allPayees || data.topPayees)]
    .filter(
      p =>
        p.amount > 0 &&
        p.payee !== 'Unknown' &&
        !p.payee.startsWith('Transfer: ') &&
        !p.payee.startsWith('deleted: '),
    )
    .sort((a, b) => b.transactionCount - a.transactionCount)[0];
  if (favouritePayee) {
    funStats.push({ label: 'Most visited', value: favouritePayee.payee });
  }

  const spendingCategories = data.topCategories.filter(c => c.amount > 0).slice(0, 5);
  const largestAmount = spendingCategories[0]?.amount || 0;
  const topCategories: ShareCardCategory[] = spendingCategories.map(category => ({
    name: category.categoryName,
    barFraction: largestAmount > 0 ? category.amount / largestAmount : 0,
    percentage: `${Math.round(category.percentage)}%`,
    amount: hideAmounts ? undefined : formatMoney(category.amount, symbol),
  }));

  return {
    year: data.year,
    hero,
    personality: data.highlights?.personality.title,
    moneyStats,
    funStats: funStats.slice(0, 4),
    topCategories,
    footer: 'Actual Budget Wrapped  ·  wrapped.actualbudget.org',
  };
}

const CATEGORY_COLORS = ['#667eea', '#764ba2', '#f093fb', '#4facfe', '#43e97b'];

function font(weight: number, size: number): string {
  return `${weight} ${size}px ${FONT_FAMILY}`;
}

/** Shrink the font until the text fits, then fall back to an ellipsis */
function fitText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  weight: number,
  size: number,
  minSize: number,
): string {
  let current = size;
  ctx.font = font(weight, current);
  while (ctx.measureText(text).width > maxWidth && current > minSize) {
    current -= 2;
    ctx.font = font(weight, current);
  }
  if (ctx.measureText(text).width <= maxWidth) {
    return text;
  }
  let shortened = text;
  while (shortened.length > 1 && ctx.measureText(`${shortened}…`).width > maxWidth) {
    shortened = shortened.slice(0, -1);
  }
  return `${shortened.trimEnd()}…`;
}

function roundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
) {
  const r = Math.min(radius, width / 2, height / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + width, y, x + width, y + height, r);
  ctx.arcTo(x + width, y + height, x, y + height, r);
  ctx.arcTo(x, y + height, x, y, r);
  ctx.arcTo(x, y, x + width, y, r);
  ctx.closePath();
}

function drawStatRow(
  ctx: CanvasRenderingContext2D,
  stats: ShareCardStat[],
  top: number,
  height: number,
) {
  const padding = 72;
  const gap = 20;
  const width = (SHARE_CARD_WIDTH - padding * 2 - gap * (stats.length - 1)) / stats.length;

  stats.forEach((stat, index) => {
    const x = padding + index * (width + gap);
    roundedRect(ctx, x, top, width, height, 28);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.1)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.2)';
    ctx.lineWidth = 2;
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.fillStyle =
      stat.tone === 'positive' ? '#4ade80' : stat.tone === 'negative' ? '#f87171' : '#ffffff';
    const value = fitText(ctx, stat.value, width - 36, 800, stats.length > 3 ? 40 : 48, 24);
    ctx.fillText(value, x + width / 2, top + height * 0.5 + 2);

    ctx.fillStyle = 'rgba(255, 255, 255, 0.75)';
    ctx.font = font(500, 26);
    ctx.fillText(stat.label, x + width / 2, top + height * 0.5 + 42);
  });
}

/**
 * Draw the summary card onto a canvas. Does nothing if the canvas has no 2D context
 * (for example in a test environment).
 */
export function drawShareCard(canvas: HTMLCanvasElement, model: ShareCardModel): void {
  canvas.width = SHARE_CARD_WIDTH;
  canvas.height = SHARE_CARD_HEIGHT;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const width = SHARE_CARD_WIDTH;
  const height = SHARE_CARD_HEIGHT;
  const padding = 72;

  // Background: the app's dark gradient with two soft colour glows
  const background = ctx.createLinearGradient(0, 0, width, height);
  background.addColorStop(0, '#1a1a2e');
  background.addColorStop(0.5, '#16213e');
  background.addColorStop(1, '#0f3460');
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, width, height);

  const glow = (x: number, y: number, radius: number, color: string) => {
    const gradient = ctx.createRadialGradient(x, y, 0, x, y, radius);
    gradient.addColorStop(0, color);
    gradient.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, width, height);
  };
  glow(140, 80, 620, 'rgba(118, 75, 162, 0.45)');
  glow(width - 80, height - 160, 640, 'rgba(79, 172, 254, 0.22)');

  ctx.textBaseline = 'alphabetic';

  // Header
  ctx.textAlign = 'left';
  ctx.fillStyle = 'rgba(255, 255, 255, 0.7)';
  ctx.font = font(700, 28);
  ctx.fillText('ACTUAL BUDGET WRAPPED', padding, 108);

  const titleGradient = ctx.createLinearGradient(padding, 0, width - padding, 0);
  titleGradient.addColorStop(0, '#667eea');
  titleGradient.addColorStop(0.5, '#a56bd6');
  titleGradient.addColorStop(1, '#f093fb');
  ctx.fillStyle = titleGradient;
  ctx.font = font(900, 104);
  ctx.fillText(`My ${model.year}`, padding, 216);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
  const tagline = fitText(ctx, model.personality || 'in review', width - padding * 2, 600, 44, 30);
  ctx.fillText(tagline, padding, 274);

  // Hero number
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffffff';
  const heroValue = fitText(ctx, model.hero.value, width - padding * 2, 900, 176, 90);
  ctx.fillText(heroValue, width / 2, 456);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.8)';
  ctx.font = font(600, 40);
  ctx.fillText(model.hero.label, width / 2, 514);

  // Stat rows
  let cursor = 560;
  if (model.moneyStats.length > 0) {
    drawStatRow(ctx, model.moneyStats, cursor, 132);
    cursor += 150;
  }
  if (model.funStats.length > 0) {
    drawStatRow(ctx, model.funStats, cursor, 132);
    cursor += 150;
  }

  // Top categories, spread over whatever space is left above the footer
  if (model.topCategories.length > 0) {
    cursor += 36;
    ctx.textAlign = 'left';
    ctx.fillStyle = 'rgba(255, 255, 255, 0.7)';
    ctx.font = font(700, 28);
    ctx.fillText('WHERE IT WENT', padding, cursor);
    cursor += 16;

    const available = height - 110 - cursor;
    const rowHeight = Math.min(84, available / model.topCategories.length);
    const barWidth = width - padding * 2;

    model.topCategories.forEach((category, index) => {
      const rowTop = cursor + index * rowHeight;
      const textY = rowTop + rowHeight * 0.5;
      const detail = category.amount
        ? `${category.amount}  ·  ${category.percentage}`
        : category.percentage;

      ctx.textAlign = 'right';
      ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
      ctx.font = font(600, 30);
      ctx.fillText(detail, width - padding, textY);
      const detailWidth = ctx.measureText(detail).width;

      ctx.textAlign = 'left';
      ctx.fillStyle = '#ffffff';
      const name = fitText(ctx, category.name, barWidth - detailWidth - 32, 700, 32, 24);
      ctx.fillText(name, padding, textY);

      const barY = textY + 14;
      roundedRect(ctx, padding, barY, barWidth, 10, 5);
      ctx.fillStyle = 'rgba(255, 255, 255, 0.12)';
      ctx.fill();
      roundedRect(ctx, padding, barY, Math.max(10, barWidth * category.barFraction), 10, 5);
      ctx.fillStyle = CATEGORY_COLORS[index % CATEGORY_COLORS.length];
      ctx.fill();
    });
  }

  // Footer
  ctx.textAlign = 'center';
  ctx.fillStyle = 'rgba(255, 255, 255, 0.55)';
  ctx.font = font(500, 26);
  ctx.fillText(model.footer, width / 2, height - 52);
}

/** Turn the drawn card into a PNG file ready to download or share */
export function shareCardToFile(canvas: HTMLCanvasElement, year: number): Promise<File | null> {
  return new Promise(resolve => {
    if (typeof canvas.toBlob !== 'function') {
      resolve(null);
      return;
    }
    canvas.toBlob(blob => {
      resolve(blob ? new File([blob], `actual-wrapped-${year}.png`, { type: 'image/png' }) : null);
    }, 'image/png');
  });
}
