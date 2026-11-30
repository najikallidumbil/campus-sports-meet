'use client'
import {useState} from 'react'
import {useStaffForm} from '../staff/use-staff-form'
import {Avatar} from '../result-card'
import type {IndividualAthlete} from '@/lib/types'

export default function AwardActions({
  internal,
  candidate,
  ready,
  published
}: {
  internal: boolean
  candidate?: string
  ready: boolean
  published: boolean
}) {
  const {submit, busy, notice} = useStaffForm()
  return (
    <>
      <form
        className="actions"
        onSubmit={e => {
          const action = ((e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement).value
          if (
            action !== 'draft' &&
            !confirm(
              action === 'publish'
                ? 'Announce the calculated Individual Champion publicly?'
                : 'Withdraw the champion announcement?'
            )
          ) {
            e.preventDefault()
            return
          }
          submit(e, 'champion_' + action)
        }}
      >
        <input type="hidden" name="expected" value={candidate ?? ''} />
        {internal ? (
          <button value="draft" disabled={busy || !candidate}>
            Save announcement draft
          </button>
        ) : (
          <button value="publish" disabled={busy || !candidate || !ready}>
            Publish Individual Champion
          </button>
        )}
        {published && (
          <button value="unpublish" disabled={busy}>
            Unpublish champion
          </button>
        )}
      </form>
      <p role="status">{notice}</p>
    </>
  )
}

export function VisibilityControl({
  visible,
  publishedContributing = 0,
  updatedAt,
  topThree = []
}: {
  visible: boolean
  publishedContributing?: number
  updatedAt?: string
  topThree?: IndividualAthlete[]
}) {
  const {submit, busy, notice} = useStaffForm()
  const [showPreview, setShowPreview] = useState(false)

  const formattedTime = updatedAt
    ? new Date(updatedAt).toLocaleString('en-IN', {
        timeZone: 'Asia/Kolkata',
        day: 'numeric',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
      })
    : 'Not yet recorded'

  return (
    <section
      id="visibility"
      className="panel"
      style={{
        marginTop: 24,
        marginBottom: 24,
        border: '1px solid #d5dfcf',
        borderRadius: 12,
        padding: 20,
        background: '#fff'
      }}
    >
      <div style={{display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 12}}>
        <div>
          <small style={{textTransform: 'uppercase', letterSpacing: 0.5, color: '#150B3B', fontWeight: 700}}>
            Public Visibility Control
          </small>
          <h3 style={{margin: '4px 0 8px', fontSize: 20, color: '#150B3B'}}>
            Show Public Individual Championship Leaderboard
          </h3>
          <p style={{margin: 0, fontSize: 13, color: '#555', maxWidth: 640}}>
            Controls whether the Live Individual Championship Top Three section appears on the public homepage and Awards page.
            When OFF, public API access is completely disabled while Super Admin internal calculations continue.
          </p>
        </div>

        {/* Status Badge */}
        <div style={{textAlign: 'right'}}>
          <span
            style={{
              display: 'inline-block',
              padding: '6px 14px',
              borderRadius: 20,
              fontWeight: 800,
              fontSize: 13,
              letterSpacing: 0.5,
              background: visible ? '#5D1DF2' : '#D4CDE6',
              color: visible ? '#fff' : '#514A70'
            }}
          >
            {visible ? '● LIVE — VISIBLE TO PUBLIC' : '○ HIDDEN — PRIVATE / OFF'}
          </span>
        </div>
      </div>

      {/* Meta Stats Bar */}
      <div
        style={{
          display: 'flex',
          gap: 20,
          flexWrap: 'wrap',
          margin: '16px 0',
          padding: '12px 16px',
          background: '#F7F6FB',
          borderRadius: 8,
          fontSize: 13,
          color: '#514A70',
          border: '1px solid #D4CDE6'
        }}
      >
        <div>
          <span>Contributing Published Events: </span>
          <strong style={{color: '#150B3B'}}>{publishedContributing}</strong>
        </div>
        <div>
          <span>Last Updated: </span>
          <strong style={{color: '#150B3B'}}>{formattedTime}</strong>
        </div>
      </div>

      {/* Actions and Toggle */}
      <div style={{display: 'flex', gap: 12, alignItems: 'center', flexWrap: 'wrap'}}>
        <form
          onSubmit={e => {
            const nextAction = visible ? 'champion_visibility_off' : 'champion_visibility_on'
            const msg = visible
              ? 'Disable public visibility of the Individual Championship Leaderboard? Public users and APIs will no longer see rankings.'
              : 'Enable public visibility of the Individual Championship Leaderboard? The current top three students will be shown to public visitors.'
            if (!confirm(msg)) {
              e.preventDefault()
              return
            }
            submit(e, nextAction)
          }}
          style={{margin: 0}}
        >
          <button
            type="submit"
            disabled={busy}
            style={{
              padding: '10px 20px',
              borderRadius: 6,
              border: 'none',
              cursor: busy ? 'not-allowed' : 'pointer',
              fontWeight: 700,
              fontSize: 14,
              background: visible ? '#E60067' : '#5D1DF2',
              color: '#fff',
              transition: 'all 0.15s ease'
            }}
          >
            {busy ? 'Updating...' : visible ? 'Turn OFF Public Visibility' : 'Turn ON Public Visibility'}
          </button>
        </form>

        <button
          type="button"
          onClick={() => setShowPreview(!showPreview)}
          style={{
            padding: '10px 18px',
            borderRadius: 6,
            border: '1px solid #150B3B',
            background: showPreview ? '#150B3B' : '#fff',
            color: showPreview ? '#fff' : '#150B3B',
            cursor: 'pointer',
            fontWeight: 600,
            fontSize: 14
          }}
        >
          {showPreview ? 'Hide Public Preview' : 'Preview Public Leaderboard'}
        </button>
      </div>

      {notice && (
        <p role="status" style={{marginTop: 12, color: '#150B3B', fontWeight: 600, fontSize: 13}}>
          {notice}
        </p>
      )}

      {/* Public Preview Drawer */}
      {showPreview && (
        <div
          style={{
            marginTop: 20,
            padding: 20,
            background: '#F7F6FB',
            border: '2px dashed #5D1DF2',
            borderRadius: 12
          }}
        >
          <div style={{display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14}}>
            <strong style={{color: '#150B3B', fontSize: 16}}>
              Preview: Public Top Three View ({visible ? 'Currently Visible' : 'Currently Hidden from Public'})
            </strong>
            <small style={{color: '#666'}}>Based exclusively on officially published results</small>
          </div>

          {topThree.length === 0 ? (
            <p style={{margin: 0, color: '#666', fontStyle: 'italic'}}>
              Championship Standings Pending — No eligible Category A results have been published yet.
            </p>
          ) : (
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))',
                gap: 14
              }}
            >
              {topThree.map(athlete => (
                <div
                  key={athlete.student_id}
                  style={{
                    background: '#fff',
                    borderRadius: 10,
                    padding: 14,
                    border: `1px solid ${athlete.rank === 1 ? '#D4AF37' : athlete.rank === 2 ? '#C0C0C0' : '#CD7F32'}`,
                    boxShadow: '0 2px 8px rgba(0,0,0,0.04)'
                  }}
                >
                  <div style={{display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8}}>
                    <span
                      style={{
                        padding: '2px 8px',
                        borderRadius: 12,
                        fontSize: 12,
                        fontWeight: 800,
                        background: athlete.rank === 1 ? '#D4AF37' : athlete.rank === 2 ? '#C0C0C0' : '#CD7F32',
                        color: athlete.rank === 1 ? '#000' : '#fff'
                      }}
                    >
                      Rank {athlete.rank}
                    </span>
                    <strong style={{fontSize: 16, color: '#150B3B'}}>{athlete.a} A pts</strong>
                  </div>
                  <div style={{display: 'flex', gap: 10, alignItems: 'center'}}>
                    <Avatar name={athlete.name} src={athlete.photo} />
                    <div>
                      <div style={{fontWeight: 700, fontSize: 14, color: '#111'}}>{athlete.name}</div>
                      <small style={{color: '#666'}}>{athlete.team}</small>
                    </div>
                  </div>
                  {athlete.tie_break > 0 && (
                    <div style={{marginTop: 8, fontSize: 12, color: '#5D1DF2', fontWeight: 600}}>
                      Tie-break: {athlete.tie_break} pts (B: {athlete.b}, C: {athlete.c})
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  )
}
