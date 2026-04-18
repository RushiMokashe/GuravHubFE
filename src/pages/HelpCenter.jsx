import { useState } from 'react';
import './Page.css';

const API_BASE = 'http://localhost:8080/api';

export default function HelpCenter() {
  const user = JSON.parse(localStorage.getItem('user') || '{}');

  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [success, setSuccess] = useState(false);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState('');

  const handleCopy = (value, label) => {
    navigator.clipboard.writeText(value).then(() => {
      setCopied(label);
      setTimeout(() => setCopied(''), 2000);
    });
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');
    setSuccess(false);

    if (!subject.trim() || !message.trim()) {
      setError('Please fill in both subject and message.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch(`${API_BASE}/help-requests`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userId: user.id,
          userName: user.fullName,
          userEmail: user.email,
          subject,
          message
        })
      });

      if (!res.ok) throw new Error('Failed to submit request');

      setSubject('');
      setMessage('');
      setSuccess(true);
      setTimeout(() => setSuccess(false), 5000);
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="pageContainer">
      <div className="pageHeader">
        <div>
          <h1>Help Center</h1>
          <p>We're here to help. Reach out via the form below or use our contact details.</p>
        </div>
      </div>

      <div className="helpGrid">
        <section className="card helpContactCard">
          <h3>Contact Information</h3>

          <div className="contactItem">
            <div className="contactIcon">📞</div>
            <div className="contactBody">
              <strong>Phone</strong>
              <div className="contactValueRow">
                <a href="tel:+919876543210">+91 98765 43210</a>
                <button
                  type="button"
                  className="copyBtn"
                  onClick={() => handleCopy('+919876543210', 'phone')}
                  title="Copy phone number"
                >
                  {copied === 'phone' ? '✓ Copied' : 'Copy'}
                </button>
              </div>
            </div>
          </div>

          <div className="contactItem">
            <div className="contactIcon">✉️</div>
            <div className="contactBody">
              <strong>Email</strong>
              <div className="contactValueRow">
                <a
                  href="https://mail.google.com/mail/?view=cm&fs=1&to=support@guravbusinesshub.com&su=Support%20Request%20-%20GuravBusinessHub"
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  support@guravbusinesshub.com
                </a>
                <button
                  type="button"
                  className="copyBtn"
                  onClick={() => handleCopy('support@guravbusinesshub.com', 'email')}
                  title="Copy email"
                >
                  {copied === 'email' ? '✓ Copied' : 'Copy'}
                </button>
              </div>
            </div>
          </div>

          <div className="contactItem">
            <div className="contactIcon">📍</div>
            <div>
              <strong>Address</strong>
              <p>GuravBusinessHub Pvt. Ltd.<br />
              42nd Commercial Avenue,<br />
              Industrial Hub, Phase II, Sector 12,<br />
              Pune, Maharashtra 411001, India</p>
            </div>
          </div>

          <div className="contactItem">
            <div className="contactIcon">🕐</div>
            <div>
              <strong>Business Hours</strong>
              <p>Monday – Saturday<br />9:00 AM – 7:00 PM IST</p>
            </div>
          </div>
        </section>

        <section className="card helpFormCard">
          <h3>Submit an Issue</h3>
          <p className="helpFormHint">Tell us what's going wrong and our team will get back to you as soon as possible.</p>

          <form onSubmit={handleSubmit} className="helpForm">
            {error && <div className="authError">{error}</div>}
            {success && <div className="helpSuccess">✓ Your request has been submitted. We'll be in touch soon!</div>}

            <label>
              Subject
              <input
                type="text"
                placeholder="Brief title of your issue"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
              />
            </label>

            <label>
              Describe your issue
              <textarea
                placeholder="Please provide as much detail as possible..."
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                rows={6}
              />
            </label>

            <button type="submit" className="saveBtn" disabled={submitting}>
              {submitting ? 'Submitting...' : 'Submit Request'}
            </button>
          </form>
        </section>
      </div>
    </div>
  );
}
