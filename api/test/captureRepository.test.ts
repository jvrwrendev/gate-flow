import test from 'node:test';
import assert from 'node:assert/strict';

// Recognition logs now live in Supabase, configured through server-only env vars.
delete process.env.SUPABASE_URL;
delete process.env.SUPABASE_SERVICE_ROLE_KEY;

const { hasSupabaseDetectionsConfig } = await import('../src/services/supabase.ts');
const repo = await import('../src/services/detection/DetectionRepository.ts');

test('recognition log repository requires server-side Supabase configuration', async () => {
  assert.equal(hasSupabaseDetectionsConfig(), false);
  await assert.rejects(
    () => repo.listCaptureEvents(10),
    /Supabase detection storage is not configured/,
  );
});
