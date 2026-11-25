/**
 * The customer's confirmed start date email.
 *
 * This is the exact wording the Scheduling hub sends from its manual
 * "Contact Customer — Confirmed Start Date" action. It lives here as a shared
 * module so the automatic send that follows a saved confirmed start date can
 * never drift from that template. The two bracketed prompts in the manual send
 * ([TIME INTERVAL] and [DATES/TIMES]) are filled from the job's saved delivery
 * window when one exists.
 */
export function buildConfirmedStartDateEmail({
  customerName,
  startDateStr,
  renovationType,
  quoteNumber,
  timeInterval,
  senderName,
}: {
  customerName?: string;
  startDateStr: string;
  renovationType?: string;
  quoteNumber?: string;
  timeInterval?: string;
  senderName?: string;
}) {
  const interval = String(timeInterval || '').trim() || '9:00 AM – 10:00 AM';
  const subject = `Confirmed Start Date — Your ${renovationType || 'renovation'} Project (${quoteNumber || ''})`;

  const body = `<div style="font-family:Arial,sans-serif;max-width:600px;margin:0 auto;color:#222;line-height:1.6;">
<p>Hello ${customerName || 'there'},</p>

<p>We have you as a confirmed start for <strong>${startDateStr}</strong>.</p>

<p>We have scheduled delivery for <strong>${startDateStr}</strong> between <strong>${interval}</strong>.</p>

<p>Kindly book the elevator for ${startDateStr} (${interval}) for disposal/pick up. Please advise that this is booked and the time the elevator is blocked for us.</p>

<p>Your project manager will meet with you on start date, to go over the job and answer any questions you may have. He will also set up the Bagster garbage bag which I will schedule to be picked up once the job is complete. Please remember that this bag will be picked up within a 5-day window of my selected date.</p>

<p>Please review the following customer home, installation, and washroom access guidelines prior to the start of your project.</p>

<h3 style="color:#333;margin-top:20px;">Customer Home Guideline:</h3>
<ul style="padding-left:20px;">
  <li>If possible, please empty the room being renovated of its contents prior to the start date of your project.</li>
  <li>Please remove any paintings/mirrors/pictures from any opposite walls as well as hallways prior to your start date and for the duration of your project.</li>
  <li>Animals must be kept in a separate room or a blocked off area away from contractors. Please note contractors will be using doors frequently and may leave them open for small periods of time.</li>
</ul>

<h3 style="color:#333;margin-top:20px;">Installation Service:</h3>
<ul style="padding-left:20px;">
  <li>A project manager along with our installer will arrive between <strong>9:00 AM – 10:00 AM</strong>.</li>
  <li>On the first day of your project, a TriCoast Renovations project manager will provide you with their contact information and review the scope of work with you. This same project manager will visit the site as needed throughout your project duration.</li>
  <li>Day 1–2 will be the loudest due to demolition. Please notify other parties as necessary.</li>
  <li><strong>PLEASE</strong> be mindful when walking on floor coverings as they tend to be slippery on hardwood or tile and tend to bunch up on stairs.</li>
  <li>We will be working / cutting / prepping materials in your garage or other work areas. We will do our best to contain the dust in our designated work areas. Please close any doors, cover, or remove anything that you do not want exposed to dust.</li>
  <li>Installers will work from around <strong>9:00 AM – 4:00 PM, Monday – Friday</strong>.</li>
  <li>Please note that your project manager will be installing a lockbox on start date. Kindly ensure that you have an extra key available at that time. If you are not comfortable with the use of a lockbox, you will be required to be home each day during your renovation to ensure that all trades have access to your property when needed. Please be advised that if you are not home and a trade is unable to enter, a trip charge fee will apply.</li>
</ul>

<p><em>NOTE: If you are in a condominium, not all the above may apply.</em></p>

<h3 style="color:#333;margin-top:20px;">Washroom Access</h3>
<p>During the period of work on your home, we will require a functional bathroom for our contractors to access and use. We recognize that not all homeowners will be comfortable having contractors use their personal bathrooms, and therefore offer the following solutions:</p>
<ul style="padding-left:20px;">
  <li><strong>No Fee:</strong> If you live in a condo, you can contact your property management to ensure that our contractors have access to the public washroom on your condo property.</li>
  <li><strong>Fee: $395.00.</strong> If you live in either a condo or a home and do not offer access to a bathroom, we will charge a fee of $395.00 to cover the cost of either a porta potty rental, or cover the time required for our contractors to travel to the closest public washroom.</li>
</ul>

<p>Please contact your sales representative or project manager with any issues or concerns.</p>

<p>Thank you once again for the opportunity to work in your home.</p>

<br/>
<p style="color:#444;">Thank you,<br/><br/>
<strong>${senderName || 'TriCoast Renovations'}</strong><br/>
TriCoast Renovations Inc.<br/>
4 Abacus Rd. Unit #10<br/>
Brampton, Ont. L6T 5J6<br/>
Office: 888-510-7366 | 905-669-7298<br/>
olivia@tricoastrenos.com<br/>
<a href="http://www.tricoastrenos.com" style="color:#e05c20;">www.tricoastrenos.com</a>
</p>

<p style="font-size:11px;color:#999;border-top:1px solid #eee;margin-top:20px;padding-top:12px;">
PRIVILEGE AND CONFIDENTIALITY NOTICE: This email and any attached files are intended for the named addressee only. It contains information which may be confidential and legally privileged and protected by copyright. Unless you are authorized by the addressee, you may not copy this email or any attached files, use them or disclose them to anyone else. If you received this in error, please notify the sender by replying to this email immediately and delete this message.
</p>
</div>`;

  return { subject, body };
}