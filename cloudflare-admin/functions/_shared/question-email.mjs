// Brevo is optional: no credentials are shipped to browsers or stored in the repository.
// A provider acceptance is not evidence that the recipient actually received the message.
export async function sendQuestionEmail(env, input) {
  const key = typeof env.BREVO_API_KEY === 'string' ? env.BREVO_API_KEY.trim() : '';
  const sender = typeof env.BREVO_SENDER_EMAIL === 'string' ? env.BREVO_SENDER_EMAIL.trim() : '';
  if (!key && !sender) return 'unconfigured';
  if (!key || !sender) return 'unavailable';

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const response = await fetch('https://api.brevo.com/v3/smtp/email', {
      method: 'POST',
      headers: { 'api-key': key, 'content-type': 'application/json', 'accept': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        sender: { name: 'EAD প্রশ্ন', email: sender },
        to: [{ email: 'www.mdrazu55555@gmail.com' }],
        subject: 'EAD ওয়েবসাইটে নতুন প্রশ্ন',
        textContent: `নাম: ${input.name}\nযোগাযোগ: ${input.contact}\nবিষয়: ${input.topic}\nধর্মীয় পরিচয়: ${input.religiousIdentity}\n\nপ্রশ্ন:\n${input.body}`,
      }),
    });
    return response.status === 201 ? 'accepted' : 'unavailable';
  } catch {
    return 'unavailable';
  } finally {
    clearTimeout(timer);
  }
}
