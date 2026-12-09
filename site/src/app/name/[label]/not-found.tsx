import NotFound from '../../not-found'
import { NameNotFound } from './NameNotFound'

export default function NamePageNotFound() {
  return <NameNotFound fallback={<NotFound />} />
}
