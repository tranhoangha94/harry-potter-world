import type { SpellDef } from '../systems/Spells';

const ICONS: Record<string, string> = {
  stupefy:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M13 2 4 14h7l-1 8 9-12h-7z"/></svg>',
  incendio:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M12 2c1 4 6 6 6 12a6 6 0 0 1-12 0c0-3 2-5 3-6 0 2 1 3 2 3 0-4-1-6 1-9z"/></svg>',
  glacius:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 2v20M3.3 7l17.4 10M3.3 17 20.7 7M9 4l3 3 3-3M9 20l3-3 3 3"/></svg>',
  bombarda:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="m12 2 2 6 6-3-3 6 6 2-6 2 3 6-6-3-2 6-2-6-6 3 3-6-6-2 6-2-3-6 6 3z"/></svg>',
  protego:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M12 2 4 5v6c0 5 3.5 9 8 11 4.5-2 8-6 8-11V5z"/></svg>',
  episkey:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M12 21s-8-5-8-11a4.5 4.5 0 0 1 8-3 4.5 4.5 0 0 1 8 3c0 6-8 11-8 11z"/><path d="M12 9v6M9 12h6"/></svg>',
  patronus:
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2"/></svg>',
};

function cssColor(def: SpellDef): string {
  const c = def.color;
  const m = Math.max(c.r, c.g, c.b, 1);
  return `rgb(${Math.round((c.r / m) * 255)},${Math.round((c.g / m) * 255)},${Math.round((c.b / m) * 255)})`;
}

function el<T extends HTMLElement = HTMLElement>(sel: string): T {
  const e = document.querySelector<T>(sel);
  if (!e) throw new Error(`Missing ${sel}`);
  return e;
}

export interface SlotState {
  cdFrac: number;
  cdLeft: number;
  usable: boolean;
  locked?: boolean;
}

export class Hud {
  readonly root = el('#hud');
  private readonly hpFill = el('#hp-fill');
  private readonly hpText = el('#hp-text');
  private readonly hpBar = this.hpFill.parentElement as HTMLElement;
  private readonly manaFill = el('#mana-fill');
  private readonly manaText = el('#mana-text');
  private readonly xpFill = el('#xp-fill');
  private readonly levelValue = el('#level-value');
  private readonly spellbar = el('#spellbar');
  private readonly questTitle = el('#quest-title');
  private readonly questObjs = el('#quest-objectives');
  private readonly questPanel = el('#quest-panel');
  private readonly targetBar = el('#target-bar');
  private readonly targetName = el('#target-name');
  private readonly targetFill = el('#target-fill');
  private readonly prompt = el('#prompt');
  private readonly subtitleEl = el('#subtitle');
  private readonly toasts = el('#toasts');
  private readonly marker = el('#marker');
  private readonly markerArrow = el('#marker .arrow');
  private readonly markerTitle = el('#marker-title');
  private readonly markerDist = el('#marker-dist');
  private readonly floaters = el('#floaters');
  private readonly hitmarker = el('#hitmarker');
  private readonly crosshair = el('#crosshair');
  private readonly hurt = el('#vignette-hurt');
  private readonly frost = el('#vignette-frost');
  private readonly dialogue = el('#dialogue');
  private readonly dialogueSpeaker = el('#dialogue-speaker');
  private readonly dialogueText = el('#dialogue-text');
  private slots: HTMLElement[] = [];
  private ebars: HTMLElement[] = [];
  private subtitleT = 0;
  private hurtLevel = 0;
  private questKey = '';
  private lastVitals = '';

  buildSpellbar(spells: SpellDef[]): void {
    this.spellbar.innerHTML = '';
    this.slots = [];
    spells.forEach((s, i) => {
      const d = document.createElement('div');
      d.className = 'slot';
      d.style.setProperty('--c', cssColor(s));
      d.innerHTML = `${ICONS[s.id] ?? ''}<span class="key">${i + 1}</span>${s.mana ? `<span class="cost">${s.mana}</span>` : ''}<div class="cd"></div><div class="cdtext"></div><div class="name">${s.name}</div>`;
      this.spellbar.appendChild(d);
      this.slots.push(d);
    });
    const sep = document.createElement('div');
    sep.className = 'spell-sep';
    this.spellbar.appendChild(sep);
    const extras: Array<[string, string, string, string]> = [
      ['protego', 'RMB', '#9cc8ff', 'Protego'],
      ['episkey', 'F', '#7dff9a', 'Episkey'],
      ['patronus', 'R', '#e6eeff', 'Expecto Patronum'],
    ];
    for (const [id, key, color, name] of extras) {
      const d = document.createElement('div');
      d.className = 'slot small';
      d.style.setProperty('--c', color);
      d.innerHTML = `${ICONS[id]}<span class="key">${key}</span><div class="cd"></div><div class="cdtext"></div><div class="name">${name}</div>`;
      this.spellbar.appendChild(d);
      this.slots.push(d);
    }
  }

  setSlots(selected: number, states: SlotState[], spellColor: string): void {
    this.crosshair.style.setProperty('--spell', spellColor);
    states.forEach((s, i) => {
      const slot = this.slots[i];
      if (!slot) return;
      slot.classList.toggle('selected', i === selected && !s.locked);
      slot.classList.toggle('nomana', !s.usable);
      slot.classList.toggle('locked', !!s.locked);
      (slot.querySelector('.cd') as HTMLElement).style.setProperty('--p', `${Math.round(s.cdFrac * 100)}%`);
      const txt = s.cdLeft > 0.05 ? (s.cdLeft >= 1 ? Math.ceil(s.cdLeft).toString() : s.cdLeft.toFixed(1)) : '';
      const ct = slot.querySelector('.cdtext') as HTMLElement;
      if (ct.textContent !== txt) ct.textContent = txt;
    });
  }

  setUltimateReady(ready: boolean): void {
    this.slots[this.slots.length - 1]?.classList.toggle('ready-ult', ready);
  }

  setVitals(hp: number, maxHp: number, mana: number, maxMana: number, level: number, xp: number, xpNext: number): void {
    const key = `${Math.ceil(hp)}|${maxHp}|${Math.floor(mana)}|${maxMana}|${level}|${xp}`;
    if (key === this.lastVitals) return;
    this.lastVitals = key;
    this.hpFill.style.width = `${(hp / maxHp) * 100}%`;
    this.hpText.textContent = `${Math.ceil(hp)} / ${maxHp}`;
    this.hpBar.classList.toggle('low', hp / maxHp < 0.3);
    this.manaFill.style.width = `${(mana / maxMana) * 100}%`;
    this.manaText.textContent = `${Math.floor(mana)}`;
    this.xpFill.style.width = `${Math.min(100, (xp / xpNext) * 100)}%`;
    this.levelValue.textContent = String(level);
  }

  setQuest(title: string, objectives: Array<{ text: string; done: boolean }>): void {
    const key = title + objectives.map((o) => o.text + o.done).join('|');
    if (key === this.questKey) return;
    const titleChanged = !this.questKey.startsWith(title);
    this.questKey = key;
    this.questTitle.textContent = title;
    this.questObjs.innerHTML = '';
    for (const o of objectives) {
      const li = document.createElement('li');
      li.textContent = o.text;
      if (o.done) li.className = 'done';
      this.questObjs.appendChild(li);
    }
    this.questPanel.classList.remove('pulse');
    void this.questPanel.offsetWidth;
    this.questPanel.classList.add('pulse');
    if (titleChanged) this.questPanel.style.display = title ? '' : 'none';
  }

  setTarget(name: string | null, frac = 0, boss = false, shielded = false): void {
    if (!name) {
      this.targetBar.classList.add('hidden');
      return;
    }
    this.targetBar.classList.remove('hidden');
    this.targetBar.classList.toggle('boss', boss);
    this.targetBar.classList.toggle('shielded', shielded);
    if (this.targetName.textContent !== name) this.targetName.textContent = name;
    this.targetFill.style.width = `${Math.max(0, frac) * 100}%`;
  }

  setPrompt(text: string | null): void {
    if (!text) {
      this.prompt.classList.add('hidden');
      return;
    }
    this.prompt.classList.remove('hidden');
    if (this.prompt.innerHTML !== text) this.prompt.innerHTML = text;
  }

  subtitle(speaker: string, text: string, duration = 4): void {
    this.subtitleEl.innerHTML = speaker ? `<b>${speaker}:</b> ${text}` : text;
    this.subtitleEl.classList.remove('hidden');
    this.subtitleT = duration;
  }

  toast(title: string, sub = '', danger = false): void {
    const d = document.createElement('div');
    d.className = `toast${danger ? ' danger' : ''}`;
    d.innerHTML = sub ? `${title}<small>${sub}</small>` : title;
    this.toasts.appendChild(d);
    setTimeout(() => d.remove(), 3300);
  }

  /**
   * `angle` is radians, clockwise from up. The arrow sits on a ring around the
   * crosshair and its tip points the way to walk. `detail` says the direction in words.
   */
  setMarker(x: number, y: number, angle: number, title: string, detail: string, visible: boolean): void {
    if (!visible) {
      this.marker.classList.add('hidden');
      return;
    }
    this.marker.classList.remove('hidden');
    this.marker.style.left = `${x}px`;
    this.marker.style.top = `${y}px`;
    this.markerArrow.style.transform = `rotate(${angle}rad)`;
    if (this.markerTitle.textContent !== title) this.markerTitle.textContent = title;
    if (this.markerDist.textContent !== detail) this.markerDist.textContent = detail;
  }

  damageNumber(x: number, y: number, text: string, cls = ''): void {
    const d = document.createElement('div');
    d.className = `dmg ${cls}`;
    d.textContent = text;
    d.style.left = `${x + (Math.random() - 0.5) * 30}px`;
    d.style.top = `${y}px`;
    this.floaters.appendChild(d);
    setTimeout(() => d.remove(), 820);
  }

  setEnemyBars(bars: Array<{ x: number; y: number; frac: number; w: number }>): void {
    while (this.ebars.length < bars.length) {
      const b = document.createElement('div');
      b.className = 'ebar';
      b.appendChild(document.createElement('div'));
      this.floaters.appendChild(b);
      this.ebars.push(b);
    }
    this.ebars.forEach((b, i) => {
      const s = bars[i];
      if (!s) {
        b.style.display = 'none';
        return;
      }
      b.style.display = '';
      b.style.left = `${s.x}px`;
      b.style.top = `${s.y}px`;
      b.style.width = `${s.w}px`;
      (b.firstChild as HTMLElement).style.width = `${s.frac * 100}%`;
    });
  }

  hit(kill: boolean): void {
    this.hitmarker.classList.remove('show', 'kill');
    void this.hitmarker.offsetWidth;
    this.hitmarker.classList.add('show');
    if (kill) this.hitmarker.classList.add('kill');
  }

  castPulse(): void {
    this.crosshair.classList.add('casting');
    setTimeout(() => this.crosshair.classList.remove('casting'), 60);
  }

  hurtFlash(amount: number): void {
    this.hurtLevel = Math.min(1, this.hurtLevel + amount);
  }

  showDialogue(speaker: string, text: string): void {
    this.dialogue.classList.remove('hidden');
    this.dialogueSpeaker.textContent = speaker;
    this.dialogueText.textContent = text;
  }

  hideDialogue(): void {
    this.dialogue.classList.add('hidden');
  }

  update(dt: number, hpFrac: number, frostLevel: number): void {
    this.hurtLevel = Math.max(0, this.hurtLevel - dt * 1.6);
    const low = hpFrac < 0.3 ? 0.35 + Math.sin(performance.now() / 250) * 0.1 : 0;
    this.hurt.style.opacity = String(Math.max(this.hurtLevel, low));
    this.frost.style.opacity = String(frostLevel);
    if (this.subtitleT > 0) {
      this.subtitleT -= dt;
      if (this.subtitleT <= 0) this.subtitleEl.classList.add('hidden');
    }
  }

  setVisible(v: boolean): void {
    this.root.classList.toggle('hidden', !v);
  }

  setName(name: string): void {
    const el = document.querySelector('#player-name-hud');
    if (el) el.textContent = name;
  }
}
