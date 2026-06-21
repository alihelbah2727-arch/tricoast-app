import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';

Deno.serve(async (req) => {
    try {
        const base44 = createClientFromRequest(req);
        
        const user = await base44.auth.me();
        if (!user) {
            return Response.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const { current_password, new_password } = await req.json();

        if (!current_password || !new_password) {
            return Response.json({ error: 'Current password and new password are required' }, { status: 400 });
        }

        if (new_password.length < 8) {
            return Response.json({ error: 'New password must be at least 8 characters' }, { status: 400 });
        }

        // Note: Base44 platform handles password verification and update internally
        // This function validates the request and calls the platform auth API
        await base44.auth.updatePassword({ current_password, new_password });

        return Response.json({ success: true, message: 'Password changed successfully' });
    } catch (error) {
        console.error('Password change error:', error);
        return Response.json({ error: error.message || 'Failed to change password' }, { status: 500 });
    }
});