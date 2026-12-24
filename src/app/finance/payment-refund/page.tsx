'use client'
import { useState } from 'react'
import { Toast } from '@/components/Toast'
import { PageHelpButton } from '@/components/HelpPanel'
import { PaymentSuccessModal } from '@/components/modals/finance/PaymentSuccessModal'
import { usePagePermissions } from '@/hooks/users/usePagePermissions'
import { RejectedTab } from './_components/RejectedTab'
import { PassoutLibraryDepositTab } from './_components/PassoutLibraryDepositTab'
import { FakeCertTab } from './_components/FakeCertTab'

// Rebuilt 2026-09-15 against the Refund-Eligibility Search API set (repo
// root) — the page changed from one flat "search any student, pick a
// ledger" form into three distinct eligibility-search tabs, one per refund
// category the business actually works from:
//   1. Rejected by Registrar     — refund whatever a rejected applicant
//                                  paid before rejection (main ledger).
//   2. Passout / Library Deposit — bulk-refund Library Deposit lines for
//                                  students who have passed out.
//   3. Fake-Certificate Termination — refund students terminated
//                                  mid-program for a fabricated certificate.
// Each category has its own search endpoint (its own DTO shape — none of
// them return the same fields), so a single generic search box could no
// longer cover all three. Categories 1 and 3 share the single-application,
// pick-one-ledger-line flow (RefundLedgerPicker in ./_components/shared);
// Category 2 is a bulk, multi-student flow with its own component.

// Each tab's Submit/bulk-refund buttons follow the menu's `add` permission
// (`permissionsCreate`). The earlier always-on override was removed
// 2026-10-29 so the page matches /me/menu.

type Tab = 'rejected' | 'passout' | 'fake-cert'
const TABS: { id: Tab; label: string; icon: string }[] = [
  { id: 'passout',   label: 'Passout / Library Deposit',  icon: 'lni-graduation' },
  { id: 'rejected',  label: 'Rejected by Registrar',      icon: 'lni-cross-circle' },
  { id: 'fake-cert', label: 'Fake-Certificate Termination', icon: 'lni-shield' },
]

export default function PaymentRefundPage() {
  const permissions = usePagePermissions()
  const [toast, setToast] = useState<{ msg: string; type: string } | null>(null)
  function showToast(msg: string, type = '') { setToast({ msg, type }); setTimeout(() => setToast(null), 3500) }

  const [successModal, setSuccessModal] = useState<{ title: string; rows: [string, string][] } | null>(null)
  function handleRefunded(rows: [string, string][]) {
    setSuccessModal({ title: 'Refund Recorded', rows })
  }

  const [activeTab, setActiveTab] = useState<Tab>('passout')

  return (
    <>
      <div className="page active" id="page-payment-refund">
        <div className="pg-hdr">
          <div>
            <div className="pg-title">Payment Console - Refund</div>
            <div className="pg-sub">Search a refund-eligible category → pick a payment → record the refund</div>
          </div>
          <PageHelpButton />
        </div>

        {/* .pc-tabs/.pc-tab-btn — same pill switcher Payment Console uses
            for its own Semester Payment / Other Payment tabs, in place of
            the generic .tab-bar sliding-indicator style used elsewhere. */}
        <div className="pc-tabs">
          {TABS.map(t => (
            <button
              key={t.id}
              className={`pc-tab-btn${activeTab === t.id ? ' active' : ''}`}
              onClick={() => setActiveTab(t.id)}
            >
              {/* Fixed, slightly-larger-than-text size (inline, scoped to
                  just this page's tab icons rather than the shared
                  .pc-tab-btn rule) — LineIcons glyphs aren't drawn at
                  consistent visual weight/size at a shared font-size;
                  lni-cross-circle in particular reads noticeably smaller
                  than lni-graduation/lni-shield otherwise. lineHeight: 1
                  strips the font's default extra leading, which is what
                  was pushing the enlarged glyph's box (and so its
                  flex-centered position) out of line with the label text
                  next to it. */}
              <i className={`lni ${t.icon}`} style={{ fontSize: 16, lineHeight: 1 }}></i> {t.label}
            </button>
          ))}
        </div>

        <div key={activeTab} className="tab-panel-in">
          {activeTab === 'rejected' && (
            <RejectedTab showToast={showToast} permissionsCreate={!!permissions.add} onRefunded={handleRefunded} />
          )}
          {activeTab === 'passout' && (
            <PassoutLibraryDepositTab showToast={showToast} permissionsCreate={!!permissions.add} />
          )}
          {activeTab === 'fake-cert' && (
            <FakeCertTab showToast={showToast} permissionsCreate={!!permissions.add} onRefunded={handleRefunded} />
          )}
        </div>
      </div>

      <PaymentSuccessModal
        isOpen={!!successModal}
        onClose={() => setSuccessModal(null)}
        showToast={showToast}
        title={successModal?.title ?? ''}
        rows={successModal?.rows ?? []}
      />
      <Toast toast={toast} />
    </>
  )
}
