import { SkeletonPage } from '@/components/ui';

export default function Loading() {
  return <SkeletonPage cards={4} rows={4} cols={8} />;
}
