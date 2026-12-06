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

  const traits = personality.traits || [];
  const previous = data.previousPersonality;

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

        {previous && (
          <motion.p
            className={styles.note}
            style={{ fontSize: '1.1rem', marginTop: '1.5rem' }}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ delay: 2.1 }}
          >
            {previous.title === personality.title
              ? `Just like ${previous.year}. Some things don't change.`
              : `In ${previous.year} you were ${previous.emoji ? `${previous.emoji} ` : ''}${previous.title}.`}
          </motion.p>
        )}

        {traits.length > 0 && (
          <motion.div
            className={styles.listColumns}
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: 2.3 }}
          >
            <div className={styles.listCard}>
              <div className={styles.listTitle}>What your year was made of</div>
              {traits.map((trait, index) => (
                <div key={trait.label} className={styles.trait}>
                  <div className={styles.listRow}>
                    <span className={styles.listName}>{trait.label}</span>
                    <span className={styles.listValue}>{trait.value}</span>
                  </div>
                  <div className={styles.traitTrack}>
                    <motion.div
                      className={styles.traitFill}
                      initial={{ width: 0 }}
                      animate={{ width: `${trait.share * 100}%` }}
                      transition={{ delay: 2.5 + index * 0.12, duration: 0.7 }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </motion.div>
        )}
      </motion.div>
    </PageContainer>
  );
}
