import { format, parseISO } from 'date-fns';
import { motion } from 'framer-motion';

import type { WrappedData } from '../../types';
import { formatMoney } from '../../utils/format';
import { PageContainer } from '../PageContainer';

import styles from './Page.module.css';

interface HighlightsPageProps {
  data: WrappedData;
}

const MAX_RECURRING = 6;

export function HighlightsPage({ data }: HighlightsPageProps) {
  const highlights = data.highlights;
  const symbol = data.currencySymbol;

  if (!highlights) {
    return (
      <PageContainer id="highlights-page">
        <div className={styles.content}>
          <h2 className={styles.sectionTitle}>Highlights</h2>
          <p className={styles.sectionSubtitle}>Nothing to highlight yet</p>
        </div>
      </PageContainer>
    );
  }

  const { biggestPurchase, mostExpensiveDay, recurringPayments, recurringTotal, personality } =
    highlights;

  return (
    <PageContainer id="highlights-page">
      <motion.div
        className={styles.content}
        initial={{ opacity: 0, y: 30 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.6 }}
      >
        <h2 className={styles.sectionTitle}>Highlights</h2>
        <p className={styles.sectionSubtitle}>Your spending personality this year</p>

        <motion.div
          className={styles.percentage}
          style={{ fontSize: 'clamp(2.2rem, 8vw, 5rem)' }}
          initial={{ scale: 0.5, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ delay: 0.3, type: 'spring', stiffness: 200 }}
        >
          {personality.title}
        </motion.div>
        <p className={styles.note} style={{ marginTop: '0.5rem', fontSize: '1.1rem' }}>
          {personality.description}
        </p>

        <div className={styles.statsGrid}>
          {biggestPurchase && (
            <div className={styles.statCard}>
              <div className={styles.statValue}>{formatMoney(biggestPurchase.amount, symbol)}</div>
              <div className={styles.statLabel}>Biggest purchase</div>
              <div className={styles.statDetail}>
                {biggestPurchase.payee === 'Unknown'
                  ? biggestPurchase.category
                  : biggestPurchase.payee}{' '}
                · {format(parseISO(biggestPurchase.date), 'd MMMM')}
              </div>
            </div>
          )}
          {mostExpensiveDay && (
            <div className={styles.statCard}>
              <div className={styles.statValue}>{formatMoney(mostExpensiveDay.amount, symbol)}</div>
              <div className={styles.statLabel}>Most expensive day</div>
              <div className={styles.statDetail}>
                {format(parseISO(mostExpensiveDay.date), 'EEEE d MMMM')} ·{' '}
                {mostExpensiveDay.transactionCount}{' '}
                {mostExpensiveDay.transactionCount === 1 ? 'purchase' : 'purchases'}
              </div>
            </div>
          )}
          {recurringPayments.length > 0 && (
            <div className={styles.statCard}>
              <div className={styles.statValue}>{formatMoney(recurringTotal, symbol)}</div>
              <div className={styles.statLabel}>On regular payments</div>
              <div className={styles.statDetail}>
                {recurringPayments.length} regular{' '}
                {recurringPayments.length === 1 ? 'payment' : 'payments'}
              </div>
            </div>
          )}
        </div>

        {recurringPayments.length > 0 && (
          <div className={styles.listColumns}>
            <div className={styles.listCard}>
              <div className={styles.listTitle}>Your regular payments</div>
              {recurringPayments.slice(0, MAX_RECURRING).map((payment, index) => (
                <div key={`${payment.payee}-${index}`} className={styles.listRow}>
                  <span className={styles.listName}>{payment.payee}</span>
                  <span className={styles.listValue}>
                    {symbol}
                    {payment.monthlyAmount.toLocaleString('en-US', {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 2,
                    })}{' '}
                    × {payment.payments}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        <p className={styles.note}>
          Regular payments are those made from a schedule, or paid to the same payee for a similar
          amount at the same time each month. Transfers between accounts are left out.
        </p>
      </motion.div>
    </PageContainer>
  );
}
