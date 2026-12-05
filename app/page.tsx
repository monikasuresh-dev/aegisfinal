import { Hero } from '@/components/home/hero'
import { PrivacyPromise } from '@/components/home/privacy-promise'
import { TwoMoments } from '@/components/home/two-moments'

export default function HomePage() {
  return (
    <div className="flex flex-col">
      <Hero />
      <TwoMoments />
      <PrivacyPromise />
    </div>
  )
}
