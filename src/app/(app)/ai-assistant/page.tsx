import { requireAdmin } from '@/lib/auth';
import { DemoNotice } from '@/components/DemoNotice';
import { hasSupabase } from '@/lib/supabase/env';
import { AssistantChat } from './AssistantChat';

export default async function AiAssistant() {
  await requireAdmin();
  if (!hasSupabase()) return <DemoNotice text="Demo mode: the assistant needs your Supabase connection and an AI key (Gemini or Anthropic)." />;
  return (<div className="max-w-3xl space-y-3"><h1 className="text-2xl font-semibold">Admin AI assistant</h1>
    <p className="text-sm text-muted">Private to you. Read-only access to the hub&apos;s data through fixed lookups. Private direct messages are never included. Your questions are logged privately.</p><AssistantChat /></div>);
}
