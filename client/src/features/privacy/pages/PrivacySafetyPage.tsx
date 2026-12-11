import type { JSX, ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { TopHeader } from '@/shared/layouts';

function GuidanceSection({ title, children }: { title: string; children: ReactNode }): JSX.Element {
  return (
    <section className="space-y-2 rounded-2xl border border-paper/10 bg-surface p-4 sm:p-5">
      <h2 className="text-sm font-semibold text-paper">{title}</h2>
      <div className="space-y-2 text-sm leading-6 text-mist">{children}</div>
    </section>
  );
}

export function PrivacySafetyPage(): JSX.Element {
  return (
    <div className="min-h-screen bg-ink pb-24 text-paper">
      <TopHeader title="Privacy & Safety" showBack />
      <main className="mx-auto max-w-2xl space-y-5 px-4 py-6">
        <header>
          <h1 className="font-display text-2xl font-semibold text-paper">Keep your account and information safe</h1>
          <p className="mt-2 text-sm leading-6 text-mist">
            Practical guidance for protecting your PAXI account, wallet and task submissions.
          </p>
        </header>

        <GuidanceSection title="Account and wallet security">
          <p>
            Never send your Telegram login code (OTP), account password, wallet recovery phrase or private key to another person. PAXI support will not ask you to send these secrets in a chat or task submission.
          </p>
          <p>
            Only enter a wallet recovery phrase or private key inside the wallet import or recovery screen when you intentionally restore a wallet. Never paste these details into a linked bot, external website, task response or support message.
          </p>
          <p>
            Keep banking passwords, card PINs and payment authorisation codes private. Complete payments only through the official payment flow shown in PAXI.
          </p>
        </GuidanceSection>

        <GuidanceSection title="Screenshots and task evidence">
          <p>
            Submit only the part of a screenshot needed to show your task result. Crop or cover unrelated chats, phone numbers, email addresses, account details, balances and transaction information before uploading.
          </p>
          <p>
            Do not upload private conversations, authentication screens or another person’s personal information. Evidence should show the task result, not unrelated account data.
          </p>
          <p>
            Task screenshots are stored privately and made available to authorised reviewers for the task review.
          </p>
        </GuidanceSection>

        <GuidanceSection title="Task participation">
          <p>
            PAXI tasks are intended for genuine research, learning, information gathering and product feedback. Rewards are not offered for artificial engagement such as likes, follows, subscriptions, views, shares or comments.
          </p>
          <p>
            Complete the activity described in the task, submit the requested evidence and follow the status shown on the task card. Approved evidence records task completion; the reward claim action appears when you are eligible.
          </p>
        </GuidanceSection>

        <div className="rounded-2xl border border-gold/20 bg-gold/[0.06] p-4">
          <p className="text-sm font-semibold text-paper">Need to check a task?</p>
          <p className="mt-1 text-sm leading-6 text-mist">Return to your task list to view instructions, submission status and reviewer feedback.</p>
          <Link to="/tasks" className="mt-3 inline-flex min-h-10 items-center rounded-lg bg-gold px-4 py-2 text-sm font-semibold text-ink">
            Open tasks
          </Link>
        </div>
      </main>
    </div>
  );
}

export default PrivacySafetyPage;
