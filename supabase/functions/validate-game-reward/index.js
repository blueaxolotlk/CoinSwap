// Edge function: validates game reward requests from embedded games.
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const supabaseUrl = Deno.env.get('SUPABASE_URL');
const supabaseKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');

export default async function handler(req) {
  try {
    const { createClient } = await import('https://esm.sh/@supabase/supabase-js@2');
    const supabase = createClient(supabaseUrl, supabaseKey);
    const body = await req.json();
    // body: { gameId, playerId, coins, xp }
    // Server-side authority: award rewards only after validation.
    if (typeof body.coins !== 'number' || typeof body.xp !== 'number') {
      return new Response(JSON.stringify({ error: 'invalid payload' }), { status: 400 });
    }
    const { data: profile } = await supabase.from('profiles').select('id').eq('id', body.playerId).single();
    if (!profile) return new Response(JSON.stringify({ error: 'player not found' }), { status: 404 });
    // Credit coins and xp
    await supabase.from('profiles').update({ coins: profile.coins + body.coins }).eq('id', profile.id);
    await supabase.from('profiles').update({ xp: (profile.xp || 0) + body.xp }).eq('id', profile.id);
    return new Response(JSON.stringify({ ok: true, coins: body.coins, xp: body.xp }));
  } catch (e) {
    return new Response(JSON.stringify({ error: String(e) }), { status: 500 });
  }
}
