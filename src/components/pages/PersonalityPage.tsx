import { motion } from 'framer-motion';

import type { WrappedData } from '../../types';
import { PageContainer } from '../PageContainer';

import styles from './Page.module.css';

interface PersonalityPageProps {
  data: WrappedData;
}

/** The finale: one page that reveals the year's spending personality */
export function PersonalityPage({ data }: PersonalityPageProps) {
  const personality = data.highlights?.personality;

  if (!personality) {
    return (
      <PageContainer id="personality-page">
        <div className={styles.content}>
          <h2 className={styles.sectionTitle}>Your spending personality</h2>
          <p className={styles.sectionSubtitle}>Not enough spending to tell yet</p>
        </div>
      </PageContainer>
    );
  }

  const purchases = data.transactionStats.totalCount;
  const topCategory = data.topCategories.find(category => category.amount > 0);

  return (
    <PageContainer id="personality-page">
      <motion.div
        className={styles.content}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.6 }}
      >
        <motion.p
          className={styles.sectionSubtitle}
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 0.2 }}
        >
          Your {data.year} spending personality is…
        </motion.p>

        {personality.emoji && (
          <motion.div
            style={{ fontSize: 'clamp(4rem, 14vw, 7rem)', lineHeight: 1.1 }}
            initial={{ scale: 0, rotate: -20, opacity: 0 }}
            animate={{ scale: 1, rotate: 0, opacity: 1 }}
            transition={{ delay: 0.9, type: 'spring', stiffness: 180, damping: 12 }}
            aria-hidden="true"
          >
            {personality.emoji}
          </motion.div>
        )}

        <motion.h2
          className={styles.title}
          style={{ fontSize: 'clamp(2.6rem, 9vw, 5.5rem)', marginTop: '1rem' }}
          initial={{ scale: 0.6, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          transition={{ delay: 1.2, type: 'spring', stiffness: 160 }}
        >
          {personality.title}
        </motion.h2>

        <motion.p
          className={styles.subtitle}
          style={{ fontSize: 'clamp(1.1rem, 3.5vw, 1.6rem)', marginBottom: 0 }}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          transition={{ delay: 1.8 }}
        >
          {personality.description}
        </motion.p>

        <motion.div
          className={styles.statsGrid}
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 2.3 }}
        >
          {data.totalIncome > 0 && (
            <div className={styles.statCard}>
              <div className={styles.statValue}>
                {data.savingsRate >= 0 ? '+' : ''}
                {data.savingsRate.toFixed(1)}%
              </div>
              <div className={styles.statLabel}>Savings rate</div>
            </div>
          )}
          <div className={styles.statCard}>
            <div className={styles.statValue}>{purchases.toLocaleString('en-US')}</div>
            <div className={styles.statLabel}>Transactions</div>
          </div>
          {topCategory && (
            <div className={styles.statCard}>
              <div className={styles.statValue}>{Math.round(topCategory.percentage)}%</div>
              <div className={styles.statLabel}>Went on {topCategory.categoryName}</div>
            </div>
          )}
        </motion.div>
      </motion.div>
    </PageContainer>
  );
}
