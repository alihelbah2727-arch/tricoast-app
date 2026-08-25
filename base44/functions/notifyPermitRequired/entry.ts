import { createClientFromRequest } from 'npm:@base44/sdk@0.8.31';
import { Resend } from 'npm:resend@4.5.0';
import { filterRecipientsByNotificationRule } from '../../shared/notificationRuleFilter.ts';

Deno.serve(async (req) => {
    try {
        const base44 = createClientFromRequest(req);
        const user = await base44.auth.me();

        if (!user) {
            return Response.json({ error: 'Unauthorized' }, { status: 401 });
        }

        const { quote_id, quote_number, customer_name, sales_rep_name, region } = await req.json();

        // Get all admin users
        const allUsers = await base44.asServiceRole.entities.User.filter({});
        const admins = allUsers.filter(u => u.role === 'admin');

        if (admins.length === 0) {
            return Response.json({ message: 'No admins found to notify' });
        }

        const eligibleAdmins = await filterRecipientsByNotificationRule(base44, 'permit_required', admins);
        if (eligibleAdmins.length === 0) {
            return Response.json({ message: 'Permit-required notification disabled by notification rules.' });
        }

        const resend = new Resend(Deno.env.get('RESEND_API_KEY'));

        // Send email to each admin
        let successCount = 0;
        let failureCount = 0;
        const emailPromises = eligibleAdmins.map(async (admin) => {
            try {
                const result = await resend.emails.send({
                    from: 'Tricoast Renovations <onboarding@resend.dev>',
                    to: admin.email,
                    subject: `Building Permit Required - ${customer_name}`,
                    html: `
                        <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto;">
                            <h2 style="color: #ea580c;">Building Permit Notification</h2>
                            <p>A building permit has been marked as required for the following quote:</p>
                            
                            <div style="background-color: #f3f4f6; padding: 20px; border-radius: 8px; margin: 20px 0;">
                                <p><strong>Customer:</strong> ${customer_name}</p>
                                <p><strong>Quote Number:</strong> ${quote_number || 'N/A'}</p>
                                <p><strong>Sales Rep:</strong> ${sales_rep_name || 'N/A'}</p>
                                <p><strong>Region:</strong> ${region}</p>
                            </div>
                            
                            <p>This job requires a building permit. Please ensure the necessary permits are obtained before work begins.</p>
                            
                            <p style="margin-top: 30px; font-size: 12px; color: #6b7280;">
                                This is an automated notification from the Tricoast Renovations system.
                            </p>
                        </div>
                    `,
                });
                console.log(`Email sent to ${admin.email}:`, result);
                successCount++;
            } catch (emailError) {
                console.error(`Failed to send email to ${admin.email}:`, emailError);
                failureCount++;
            }
        });

        await Promise.all(emailPromises);

        return Response.json({ 
            message: `Notified ${successCount} admin(s) about permit requirement`,
            success_count: successCount,
            failure_count: failureCount,
            admin_count: eligibleAdmins.length
        });
    } catch (error) {
        console.error('Failed to notify admins about permit:', error);
        return Response.json({ error: error.message }, { status: 500 });
    }
});