export const talkView = (): string => `
  <div class="talk">
    <section class="talk__pane talk__pane--sender" aria-labelledby="talk-title">
      <h1 class="talk__title" id="talk-title" tabindex="-1">Conversation</h1>

      <div class="talk__history" aria-label="Message history">
        <div class="empty-state">
          <p class="empty-state__mark" aria-hidden="true">·−·· ·−·· </p>
          <p class="empty-state__title">No messages yet</p>
          <p class="empty-state__body">
            Tap Morse below. Each decoded word appears here and is spoken aloud for your partner.
          </p>
        </div>
      </div>

      <p class="talk__draft">
        <span class="talk__draft-label">Current letter:</span>
        <span class="talk__draft-value">none yet</span>
      </p>

      <div class="keys-dock" aria-label="Morse keys (not connected yet)" role="group">
        <div class="key-placeholder key-placeholder--dot">
          <span class="key-placeholder__glyph" aria-hidden="true">·</span>
          <span class="key-placeholder__label">DOT</span>
        </div>
        <div class="key-placeholder key-placeholder--dash">
          <span class="key-placeholder__glyph" aria-hidden="true">−</span>
          <span class="key-placeholder__label">DASH</span>
        </div>
      </div>
    </section>

    <section class="talk__pane talk__pane--partner" aria-labelledby="partner-title">
      <h2 class="talk__title" id="partner-title">Partner view</h2>
      <div class="empty-state">
        <p class="empty-state__title">Waiting for the first message</p>
        <p class="empty-state__body">
          Decoded words show here as they are spoken. Replies typed here are sent back as
          vibration. Keep replies short: about 24 characters reads comfortably by touch.
        </p>
      </div>
    </section>
  </div>
`;
