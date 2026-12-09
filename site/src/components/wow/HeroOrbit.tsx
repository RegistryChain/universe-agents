import { Drift } from './Drift'
import styles from './Motion.module.css'

/** Absolute decorative artwork: place inside a position:relative hero. Hidden below 900px. */
export function HeroOrbit({ className }: { className?: string }) {
  return <div className={`${styles.orbit} ${className ?? ''}`} aria-hidden>
    <Drift depth={7} className={styles.orbitLayer}><div className={styles.ringOuter} /><span className={`${styles.orbitDot} ${styles.dotOne}`} /><span className={`${styles.orbitSquare} ${styles.squareOne}`} /></Drift>
    <Drift depth={-13} className={styles.orbitLayer}><div className={styles.ringMiddle} /><span className={`${styles.orbitDot} ${styles.dotTwo}`} /><span className={`${styles.orbitSquare} ${styles.squareTwo}`} /></Drift>
    <Drift depth={22} className={styles.orbitLayer}><div className={styles.ringInner} /><div className={styles.orbitCore}><span /><span /><span /><span /></div><span className={`${styles.orbitDot} ${styles.dotThree}`} /></Drift>
    <span className={styles.orbitCross}>+</span>
  </div>
}
