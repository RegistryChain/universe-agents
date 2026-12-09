import { initialsOf } from '@/lib/directory/rows'
import { leaders } from './leaders.data'
import { Tilt } from './Tilt'
import styles from './Leaders.module.css'

export function Leaders() {
  if (!leaders.length) return null
  return <section className={styles.section} aria-labelledby="industry-leaders-heading">
    <p className={styles.eyebrow}>THE CASE FOR AGENT IDENTITY</p>
    <h2 id="industry-leaders-heading">Agent ID, by industry leaders</h2>
    <div className={styles.grid}>{leaders.map((leader) => <Tilt key={`${leader.name}-${leader.sourceUrl}`} className={styles.tilt}>
      <article className={styles.card}>
        <span className={styles.quoteMark} aria-hidden>“</span>
        <blockquote><p>“{leader.quote}”</p>{leader.translation && <p className={styles.translation}>Our translation: {leader.translation}</p>}</blockquote>
        <div className={styles.person}>
          <div className={styles.avatar} aria-hidden>
            {leader.photo?.startsWith('/leaders/') ? <img src={leader.photo} alt="" width={48} height={48} loading="lazy" decoding="async" /> : initialsOf(leader.name)}
          </div>
          <div><h3>{leader.name}</h3><p>{leader.role}{leader.role && leader.org ? ' · ' : ''}{leader.org}</p></div>
        </div>
        <a className={styles.source} href={leader.sourceUrl} target="_blank" rel="noopener noreferrer" aria-label={`Source: ${leader.sourceLabel}, ${leader.date} (opens in a new tab)`}><span>Source <span aria-hidden>↗</span></span><time dateTime={leader.date}>{leader.date}</time></a>
      </article>
    </Tilt>)}</div>
    <p className={styles.note}>Public statements, quoted with their sources. Not endorsements of Open Agent.</p>
  </section>
}
