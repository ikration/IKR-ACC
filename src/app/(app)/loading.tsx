import { SkeletonPage } from '@/components/ui';

export default function Loading() {
  return <SkeletonPage cards={4} hero rows={6} cols={8} />;
}
