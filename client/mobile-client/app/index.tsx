import { useEffect } from 'react';
import { useRouter } from 'expo-router';
import { AuthBootstrapSkeleton } from '@/src/components/layout/screen-skeletons';
import { useAuth } from '@/src/context/AuthContext';

export default function Index() {
  const { isAuthenticated, isLoading } = useAuth();
  const router = useRouter();

  useEffect(() => {
    if (isLoading) return;
    router.replace(isAuthenticated ? '/(app)/(tabs)' : '/(auth)/welcome');
  }, [isAuthenticated, isLoading, router]);

  return <AuthBootstrapSkeleton />;
}
