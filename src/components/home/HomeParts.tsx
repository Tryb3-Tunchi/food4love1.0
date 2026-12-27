import {
  AVATAR_GRADIENTS,
  CHAT,
  DECK,
  DISH,
  type DishKind,
} from './homeContent'

/**
 * Joins class names, skipping falsy ones. The project's Prettier plugin trims spaces inside
 * className strings, so a conditional class must never rely on a leading space.
 */
export const cx = (...names: Array<string | false | null | undefined>) =>
  names.filter(Boolean).join(' ')

/** A photographed dish cutout with its soft table shadow. */
export function Plate({
  k,
  small = false,
  lazy = false,
}: {
  k: DishKind
  small?: boolean
  lazy?: boolean
}) {
  const [L, S] = DISH[k]
  const f = (n: number) => `/homepage/dish-${k}-${n}.webp`
  return (
    <span className={cx('ph', k === 'zobo' && 'glass')}>
      {small ? (
        <img
          src={f(S)}
          width={S}
          height={S}
          alt=""
          decoding="async"
          loading={lazy ? 'lazy' : undefined}
          draggable={false}
        />
      ) : (
        <img
          src={f(L)}
          srcSet={`${f(S)} ${S}w, ${f(L)} ${L}w`}
          sizes="(max-width:767px) 45vw, 30vw"
          width={L}
          height={L}
          alt=""
          decoding="async"
          loading={lazy ? 'lazy' : undefined}
          draggable={false}
        />
      )}
    </span>
  )
}

/** Letter avatar used for illustrative profiles. */
export function Avatar({
  name,
  i,
  className = 'av',
  style,
}: {
  name: string
  i: number
  className?: string
  style?: React.CSSProperties
}) {
  return (
    <div
      className={className}
      style={{
        background: AVATAR_GRADIENTS[i % AVATAR_GRADIENTS.length],
        ...style,
      }}
    >
      {name[0]}
    </div>
  )
}

const Heart = ({ fill = 'currentColor' }: { fill?: string }) => (
  <svg viewBox="0 0 24 24" fill={fill}>
    <path d="M12 21s-7.5-4.6-9.5-9.2C1.2 8.6 3.3 5 6.8 5c2.1 0 3.6 1.1 5.2 3 1.6-1.9 3.1-3 5.2-3 3.5 0 5.6 3.6 4.3 6.8C19.5 16.4 12 21 12 21Z" />
  </svg>
)

export type ScreenKind = 's-discover' | 's-match' | 's-chat' | 's-book'

/**
 * The four app screens of the story phone. `animated` gives the elements the ids the scroll
 * timeline drives; the static fallback renders one screen per step without ids.
 */
export function PhoneScreens({
  animated,
  only,
}: {
  animated: boolean
  only?: ScreenKind
}) {
  const id = (v: string) => (animated ? v : undefined)
  const show = (s: ScreenKind) => !only || only === s
  return (
    <div className="fl">
      <div className="frame">
        <div className="screen">
          <div className="status">
            <span>9:41</span>
            <span className="island" />
            <span className="bat" />
          </div>

          {show('s-discover') && (
            <div className="scr s-discover">
              <div className="appbar">
                <img src="/logo4lfood11.png" alt="" width={22} height={22} />
                <b>Discover</b>
                <span className="loc">
                  <svg
                    width="10"
                    height="10"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="3"
                  >
                    <path d="M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 1 1 16 0Z" />
                    <circle cx="12" cy="10" r="3" />
                  </svg>
                  Yaba, Lagos
                </span>
              </div>
              <div className="deck" id={id('deck')}>
                {DECK.map((c, i) => (
                  <div className="card" key={c.n} style={{ zIndex: 9 - i }}>
                    <div className="ctb tblbg" />
                    <div className="pl">
                      <Plate k={c.k} />
                    </div>
                    <div className="shade" />
                    <div className="bars">
                      <i />
                      <i />
                      <i />
                    </div>
                    <div className="info">
                      <h3>{c.n}</h3>
                      <div className="meta">
                        <span>{c.loc}, Lagos</span>
                        <em>{c.price}</em>
                      </div>
                      <div className="chips">
                        {c.chips.map((x) => (
                          <span key={x}>{x}</span>
                        ))}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
              <div className="acts">
                <div className="act x" id={id('aX')}>
                  <svg
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.6"
                    strokeLinecap="round"
                  >
                    <path d="M18 6 6 18M6 6l12 12" />
                  </svg>
                </div>
                <div className="act h" id={id('aH')}>
                  <Heart fill="#fff" />
                </div>
                <div className="act s">
                  <svg viewBox="0 0 24 24" fill="currentColor">
                    <path d="m12 2.5 2.9 6.1 6.6.8-4.9 4.6 1.3 6.6L12 17.3l-5.9 3.3 1.3-6.6L2.5 9.4l6.6-.8z" />
                  </svg>
                </div>
              </div>
              {animated && (
                <div className="toast" id="toast">
                  Match request sent to Adaeze
                </div>
              )}
            </div>
          )}

          {show('s-match') && (
            <div className="scr s-match" id={id('sMatch')}>
              <div className="pair">
                <div className="av a" id={id('avA')}>
                  <Avatar
                    name="Tobi"
                    i={3}
                    style={{ width: '100%', height: '100%' }}
                  />
                </div>
                <div className="av b" id={id('avB')}>
                  <Avatar
                    name="Adaeze"
                    i={0}
                    style={{ width: '100%', height: '100%' }}
                  />
                </div>
                <div className="hb" id={id('hb')}>
                  <Heart />
                </div>
              </div>
              <h3 id={id('mT')}>It&apos;s a Match!</h3>
              <p>Adaeze accepted your request. Say hi and start planning.</p>
              <div className="say">Say hi</div>
              <div className="keep">Keep discovering</div>
            </div>
          )}

          {show('s-chat') && (
            <div className="scr s-chat" id={id('sChat')}>
              <div className="chead">
                <svg
                  width="16"
                  height="16"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.4"
                >
                  <path d="m15 18-6-6 6-6" />
                </svg>
                <div className="av">
                  <Avatar
                    name="Adaeze"
                    i={0}
                    style={{ width: '100%', height: '100%' }}
                  />
                </div>
                <div>
                  <b>Adaeze O.</b>
                  <span>Home cook · Yaba</span>
                </div>
              </div>
              <div className="msgs" id={id('msgs')}>
                {CHAT.map((m) => (
                  <div key={m.t} className={`bub ${m.me ? 'me' : 'them'}`}>
                    {m.t}
                  </div>
                ))}
                {animated && (
                  <div className="typing" id="typing">
                    <i />
                    <i />
                    <i />
                  </div>
                )}
              </div>
              <div className="cin">
                Message…
                <i>
                  <svg
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.4"
                  >
                    <path d="m22 2-7 20-4-9-9-4Z" />
                  </svg>
                </i>
              </div>
            </div>
          )}

          {show('s-book') && (
            <div className="scr s-book" id={id('sBook')}>
              <div className="dim" />
              <div className="sheet" id={id('sheet')}>
                <div className="grab" />
                <h4>Book Adaeze</h4>
                <div className="sub">Saturday · 7:00 pm</div>
                <div className="dish">
                  <div className="t">
                    <Plate k="soup" small />
                  </div>
                  <div>
                    <b>Ofe onugbu &amp; pounded yam</b>
                    <span>₦6,500 per person</span>
                  </div>
                </div>
                <div className="lab">How would you like it?</div>
                <div className="opt" id={id('o1')}>
                  <span
                    className="ring2"
                    style={animated ? undefined : { opacity: 1 }}
                  />
                  <span className="rad">
                    <i style={animated ? undefined : { transform: 'none' }} />
                  </span>
                  Cook at my place
                </div>
                <div
                  className="help"
                  id={id('help')}
                  style={animated ? undefined : { opacity: 1 }}
                >
                  The cook comes to your address and prepares the meal there.
                </div>
                <div className="opt">
                  <span className="rad" />
                  Delivery
                </div>
                <div className="opt">
                  <span className="rad" />I will collect it
                </div>
                <div className="row">
                  <span className="lab" style={{ margin: '6px 0' }}>
                    Guests
                  </span>
                  <span className="step">
                    <i>−</i>
                    <span id={id('gN')}>2</span>
                    <i>+</i>
                  </span>
                </div>
                <div className="row pr">
                  <span>Subtotal</span>
                  <span id={id('pS')}>₦13,000</span>
                </div>
                <div className="row pr">
                  <span>Service fee (5%)</span>
                  <span id={id('pF')}>₦650</span>
                </div>
                <div className="row t pr">
                  <span>Total</span>
                  <span id={id('pT')}>₦13,650</span>
                </div>
                <div className="send" id={id('send')}>
                  Send booking request
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}
