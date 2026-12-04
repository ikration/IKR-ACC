import { SkeletonPage } from '@/components/ui';

export default function Loading() {
  return <SkeletonPage cards={4} rows={8} cols={8} />;
}
