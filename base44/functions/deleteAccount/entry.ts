import { createClientFromRequest } from 'npm:@base44/sdk@0.8.40';

export default async function(req) {
  try {
    const base44 = createClientFromRequest(req);
    const user = await base44.auth.me();
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const { confirmation } = await req.json().catch(() => ({}));
    if (confirmation !== 'DELETE') {
      return Response.json({ error: 'Confirmation string "DELETE" is required' }, { status: 400 });
    }

    await base44.asServiceRole.entities.User.delete(user.id);
    return Response.json({ success: true, message: 'Account deleted' });
  } catch (error) {
    console.error('deleteAccount error:', error);
    return Response.json({ error: error.message || 'Failed to delete account' }, { status: 500 });
  }
}