gsap.registerPlugin(ScrollTrigger, SplitText)

const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
const isSmallScreen = window.matchMedia('(max-width: 700px)').matches

// The mobile URL bar showing/hiding fires resize: don't recalculate every trigger mid-scroll for it
ScrollTrigger.config({ ignoreMobileResize: true })

/* ================= SMOOTH SCROLL (Lenis, as in the Ironhill component) ================= */
let lenis = null
if (!reduceMotion && window.Lenis) {
	lenis = new Lenis({ lerp: 0.1 })
	lenis.on('scroll', ScrollTrigger.update)
	gsap.ticker.add(time => lenis.raf(time * 1000))
	gsap.ticker.lagSmoothing(0)
}

/* ================= MOBILE MENU (native <dialog>: focus trap, Esc and inert page for free) ================= */
const sheet = document.getElementById('menu')
const openButton = document.querySelector('[data-menu-open]')

function openMenu() {
	if (sheet.open) return
	sheet.showModal()
	openButton.setAttribute('aria-expanded', 'true')
	document.documentElement.classList.add('menu-open')
	lenis && lenis.stop()
	requestAnimationFrame(() => sheet.classList.add('is-open'))
}

function closeMenu(afterClose) {
	if (!sheet.open) return afterClose && afterClose()
	sheet.classList.remove('is-open')
	const finish = () => {
		sheet.close()
		openButton.setAttribute('aria-expanded', 'false')
		document.documentElement.classList.remove('menu-open')
		lenis && lenis.start()
		afterClose && afterClose()
	}
	if (reduceMotion) finish()
	else setTimeout(finish, 260)
}

openButton.addEventListener('click', openMenu)
sheet.querySelector('[data-menu-close]').addEventListener('click', () => closeMenu())
sheet.addEventListener('cancel', event => {
	event.preventDefault() // Esc: run the exit transition instead of an instant close
	closeMenu()
})
sheet.addEventListener('click', event => {
	if (event.target === sheet) closeMenu() // tap on the backdrop
})

/* ================= IN-PAGE LINKS ================= */
function goTo(id) {
	const target = id.length > 1 && document.querySelector(id)
	if (!target) return
	if (lenis) lenis.scrollTo(target, { offset: id === '#inicio' ? 0 : -10, duration: 1 })
	else target.scrollIntoView()
	target.setAttribute('tabindex', '-1')
	target.focus({ preventScroll: true })
}

document.querySelectorAll('a[href^="#"]').forEach(link => {
	link.addEventListener('click', event => {
		const id = link.getAttribute('href')
		if (id.length < 2 || !document.querySelector(id)) return
		event.preventDefault()
		if (sheet.contains(link)) closeMenu(() => goTo(id))
		else goTo(id)
	})
})

/* ================= DISSOLVE SHADER (from Ironhill) ================= */
/* ================= DISSOLVE SHADER (from Ironhill, plain WebGL: no Three.js needed) ================= */
const vertexShader = `
  attribute vec2 position;
  varying vec2 vUv;
  void main() {
    vUv = position * 0.5 + 0.5;
    gl_Position = vec4(position, 0.0, 1.0);
  }
`

const fragmentShader = `
  precision highp float;
  uniform float uProgress;
  uniform vec2 uResolution;
  uniform vec3 uColor;
  uniform float uSpread;
  varying vec2 vUv;

  float Hash(vec2 p) {
    vec3 p2 = vec3(p.xy, 1.0);
    return fract(sin(dot(p2, vec3(37.1, 61.7, 12.4))) * 3758.5453123);
  }

  float noise(in vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f *= f * (3.0 - 2.0 * f);
    return mix(
      mix(Hash(i + vec2(0.0, 0.0)), Hash(i + vec2(1.0, 0.0)), f.x),
      mix(Hash(i + vec2(0.0, 1.0)), Hash(i + vec2(1.0, 1.0)), f.x),
      f.y
    );
  }

  float fbm(vec2 p) {
    float v = 0.0;
    v += noise(p * 1.0) * 0.5;
    v += noise(p * 2.0) * 0.25;
    v += noise(p * 4.0) * 0.125;
    return v;
  }

  void main() {
    vec2 uv = vUv;
    float aspect = uResolution.x / uResolution.y;
    vec2 centeredUv = (uv - 0.5) * vec2(aspect, 1.0);

    float dissolveEdge = uv.y - uProgress * 1.2;
    float noiseValue = fbm(centeredUv * 15.0);
    float d = dissolveEdge + noiseValue * uSpread;

    float pixelSize = 1.0 / uResolution.y;
    float alpha = 1.0 - smoothstep(-pixelSize, pixelSize, d);

    gl_FragColor = vec4(uColor * alpha, alpha);
  }
`

function createDissolve(canvas, host, color, spread = 0.5) {
	const gl = canvas.getContext('webgl', { alpha: true, antialias: false, premultipliedAlpha: true, depth: false, stencil: false, powerPreference: 'high-performance' })
	if (!gl) return null
	const compile = (type, src) => {
		const s = gl.createShader(type)
		gl.shaderSource(s, src)
		gl.compileShader(s)
		return gl.getShaderParameter(s, gl.COMPILE_STATUS) ? s : null
	}
	const vs = compile(gl.VERTEX_SHADER, vertexShader)
	const fs = compile(gl.FRAGMENT_SHADER, fragmentShader)
	if (!vs || !fs) return null
	const program = gl.createProgram()
	gl.attachShader(program, vs)
	gl.attachShader(program, fs)
	gl.linkProgram(program)
	if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null
	gl.useProgram(program)

	// One triangle that covers the whole canvas
	gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer())
	gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW)
	const position = gl.getAttribLocation(program, 'position')
	gl.enableVertexAttribArray(position)
	gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0)

	const u = name => gl.getUniformLocation(program, name)
	const m = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(color)
	gl.uniform3f(u('uColor'), parseInt(m[1], 16) / 255, parseInt(m[2], 16) / 255, parseInt(m[3], 16) / 255)
	gl.uniform1f(u('uSpread'), spread)
	const uProgress = u('uProgress')
	const uResolution = u('uResolution')
	let progress = 0
	let queued = false
	let size = ''

	const render = () => {
		queued = false
		gl.uniform1f(uProgress, progress)
		gl.clearColor(0, 0, 0, 0)
		gl.clear(gl.COLOR_BUFFER_BIT)
		gl.drawArrays(gl.TRIANGLES, 0, 3)
	}
	// At most one draw per frame, however many scroll events arrive
	const schedule = () => {
		if (queued) return
		queued = true
		requestAnimationFrame(render)
	}
	const resize = () => {
		const w = host.offsetWidth
		const h = host.offsetHeight
		if (`${w}x${h}` === size) return // URL-bar resizes keep the same box: skip the reallocation
		size = `${w}x${h}`
		// The noise edge is soft, so phones draw it below native resolution and let CSS scale it
		const ratio = isSmallScreen ? 0.75 : Math.min(window.devicePixelRatio, 1.5)
		canvas.width = Math.round(w * ratio)
		canvas.height = Math.round(h * ratio)
		gl.viewport(0, 0, canvas.width, canvas.height)
		gl.uniform2f(uResolution, w, h)
		schedule()
	}
	resize()
	window.addEventListener('resize', resize)

	return {
		set(value) {
			if (value === progress) return
			progress = value
			schedule()
		},
	}
}

/* ================= HERO ================= */
const hero = document.querySelector('.hero')
const heroRow = document.querySelector('.hero__row')
const heroDissolve = createDissolve(document.querySelector('.hero__canvas'), heroRow, '#f6f2ee', 0.5)
if (!heroDissolve) hero.classList.add('hero__fallback')

if (heroDissolve) {
	ScrollTrigger.create({
		trigger: heroRow,
		start: 'top top',
		end: 'bottom bottom',
		// 1.3: the veil closes before the end of the run, so the transition feels quicker
		onUpdate: self => heroDissolve.set(Math.min(self.progress * 1.3, 1.3)),
		onRefresh: self => heroDissolve.set(Math.min(self.progress * 1.3, 1.3)),
	})
}

// Word-by-word reveal of the statement (Ironhill)
const statement = document.querySelector('.hero__statement')
const statementSplit = new SplitText(statement, { type: 'words' })
if (!reduceMotion) {
	gsap.fromTo(
		statementSplit.words,
		{ opacity: 0.1 },
		{
			opacity: 1,
			ease: 'none',
			stagger: 0.1,
			scrollTrigger: { trigger: '.hero__content', start: 'top 25%', end: 'bottom 100%', scrub: true },
		}
	)
}

if (!reduceMotion) {
	// Foreground parallax (Ironhill "twigs": here gold glitter strokes and the two specialists)
	const fgScroll = { trigger: hero, start: 'top top', end: 'bottom top', scrub: true }
	gsap.to('.hero__glitter--a', { y: () => -window.innerHeight * 2.1, ease: 'none', scrollTrigger: fgScroll })
	gsap.to('.hero__glitter--b', { y: () => -window.innerHeight * 3.4, ease: 'none', scrollTrigger: { ...fgScroll } })
	gsap.to('.hero__person--left', { y: () => -window.innerHeight * 1.05, ease: 'none', scrollTrigger: { ...fgScroll } })
	gsap.to('.hero__person--right', { y: () => -window.innerHeight * 1.5, ease: 'none', scrollTrigger: { ...fgScroll } })
	// The cut-out figures leave with the veil instead of floating over the cream with a hard bottom edge
	gsap.to('.hero__person', { opacity: 0, ease: 'none', scrollTrigger: { trigger: heroRow, start: () => `${window.innerHeight * 0.12} top`, end: () => `${window.innerHeight * (isSmallScreen ? 0.4 : 0.55)} top`, scrub: true } })
	gsap.to('.hero__bg', { yPercent: 8, scale: 1.06, ease: 'none', scrollTrigger: { trigger: heroRow, start: 'top top', end: 'bottom top', scrub: true } })
	gsap.to('.hero__top', { yPercent: 18, opacity: 0, ease: 'none', scrollTrigger: { trigger: heroRow, start: 'top top', end: '45% top', scrub: true } })

	// One authored entrance: the name rises letter by letter out of its mask
	document.fonts.ready.then(() => {
		const name = new SplitText('.hero__name', { type: 'chars', mask: 'chars', aria: 'none' })
		gsap
			.timeline({ defaults: { ease: 'expo.out' } })
			.from('.hero__bg', { scale: 1.08, duration: 1.4, ease: 'power3.out' }, 0)
			.from(name.chars, { yPercent: 105, duration: 0.9, stagger: 0.03 }, 0.05)
			.from('.hero__script', { opacity: 0, y: 24, duration: 0.9 }, 0.35)
			.from('.hero__sub', { opacity: 0, y: 12, duration: 0.8 }, 0.5)
			.from('.hero__person', { opacity: 0, yPercent: 10, duration: 1, stagger: 0.08 }, 0.25)
			// Glitter stays painted from the first frame: it is the LCP element on phones
			.from('.hero__glitter', { xPercent: -6, duration: 1.4, stagger: 0.1, ease: 'expo.out' }, 0.1)
			.from('.nav', { opacity: 0, y: -12, duration: 0.7 }, 0.3)
	})
}

/* ================= NAV ================= */
const nav = document.querySelector('[data-nav]')
ScrollTrigger.create({
	trigger: heroRow,
	start: () => `${window.innerHeight * (isSmallScreen ? 0.3 : 0.6)} top`,
	onEnter: () => nav.classList.add('is-solid'),
	onLeaveBack: () => nav.classList.remove('is-solid'),
})
/* ================= HEADINGS: lines rise from a mask ================= */
if (!reduceMotion) {
	document.fonts.ready.then(() => {
		document.querySelectorAll('main .display').forEach(heading => {
			const split = new SplitText(heading, { type: 'lines', mask: 'lines', linesClass: 'line' })
			gsap.from(split.lines, {
				yPercent: 110,
				duration: 0.8,
				ease: 'expo.out',
				stagger: 0.06,
				scrollTrigger: { trigger: heading, start: 'top 92%', once: true },
			})
		})
		ScrollTrigger.refresh()
	})
}

/* ================= CEJAS: horizontal scroll ================= */
const mm = gsap.matchMedia()
mm.add('(min-width: 900px) and (prefers-reduced-motion: no-preference)', () => {
	const track = document.querySelector('.cejas__track')
	const distance = () => track.scrollWidth - window.innerWidth
	const scroller = gsap.to(track, {
		x: () => -distance(),
		ease: 'none',
		scrollTrigger: {
			trigger: '.cejas__pin',
			pin: true,
			scrub: 1,
			start: 'top top',
			end: () => `+=${distance()}`,
			invalidateOnRefresh: true,
		},
	})

	track.querySelectorAll('.tech').forEach(tech => {
		const main = tech.querySelector('.tech__main img')
		const aside = tech.querySelector('.tech__aside')
		gsap.fromTo(main, { xPercent: -7 }, { xPercent: 7, ease: 'none', scrollTrigger: { trigger: tech, containerAnimation: scroller, start: 'left right', end: 'right left', scrub: true } })
		gsap.fromTo(aside, { y: 0 }, { y: -60, ease: 'none', scrollTrigger: { trigger: tech, containerAnimation: scroller, start: 'left right', end: 'right left', scrub: true } })
		gsap.from(tech.querySelector('.tech__main'), {
			clipPath: 'inset(100% 0% 0% 0% round 999px 999px 20px 20px)',
			duration: 1.3,
			ease: 'expo.out',
			scrollTrigger: { trigger: tech, containerAnimation: scroller, start: 'left 85%', once: true },
		})
	})
})

/* ================= NAV ON DARK SECTIONS (after the pin so positions include its spacing) ================= */
const darkSections = [...document.querySelectorAll('.piel, .cta, .foot')]
const updateNavTone = () => {
	const y = nav.offsetHeight / 2
	const onDark = darkSections.some(section => {
		const r = section.getBoundingClientRect()
		return r.top <= y && r.bottom >= y
	})
	nav.classList.toggle('is-dark', onDark)
}
let toneQueued = false
window.addEventListener('scroll', () => {
	if (toneQueued) return
	toneQueued = true
	requestAnimationFrame(() => { toneQueued = false; updateNavTone() })
}, { passive: true })
updateNavTone()

/* ================= PARALLAX IMAGES ================= */
if (!reduceMotion) {
	document.querySelectorAll('[data-speed]').forEach(img => {
		const up = Number(img.dataset.speed) < 0
		const range = img.closest('.labios__hero') ? 16 : 14
		gsap.fromTo(
			img,
			{ yPercent: up ? 0 : -range },
			{ yPercent: up ? -range : 0, ease: 'none', scrollTrigger: { trigger: img.parentElement, start: 'top bottom', end: 'bottom top', scrub: true } }
		)
	})
}

/* ================= RESULTADOS: before / after ================= */
const tabs = [...document.querySelectorAll('.results__tabs [role="tab"]')]
const frames = [document.querySelector('.pair--before .pair__frame'), document.querySelector('.pair--after .pair__frame')]
let swapping = null

function showPair(tab) {
	tabs.forEach(t => {
		const on = t === tab
		t.setAttribute('aria-selected', on)
		t.tabIndex = on ? 0 : -1
	})
	const names = [tab.dataset.before, tab.dataset.after]
	const labels = ['antes', 'después']
	if (swapping) swapping.progress(1)
	swapping = gsap.timeline()
	frames.forEach((frame, i) => {
		const next = new Image()
		next.src = `assets/img/${names[i]}.webp`
		next.alt = `${tab.dataset.label}, ${labels[i]}`
		frame.appendChild(next)
		const old = [...frame.querySelectorAll('img')].slice(0, -1)
		if (reduceMotion) {
			old.forEach(o => o.remove())
			return
		}
		swapping.fromTo(
			next,
			{ clipPath: i === 0 ? 'inset(100% 0% 0% 0%)' : 'inset(0% 0% 100% 0%)', scale: 1.12 },
			{ clipPath: 'inset(0% 0% 0% 0%)', scale: 1, duration: 0.7, ease: 'expo.out', onComplete: () => old.forEach(o => o.remove()) },
			i * 0.08
		)
	})
}

tabs.forEach((tab, index) => {
	tab.tabIndex = index === 0 ? 0 : -1
	tab.addEventListener('click', () => tab.getAttribute('aria-selected') !== 'true' && showPair(tab))
	tab.addEventListener('keydown', event => {
		const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0
		if (!step) return
		const next = tabs[(index + step + tabs.length) % tabs.length]
		next.focus()
		showPair(next)
	})
})

// Warm the cache for the other pairs once the page is idle
setTimeout(() => {
	tabs.slice(1).forEach(tab => {
		;[tab.dataset.before, tab.dataset.after].forEach(n => {
			const img = new Image()
			img.src = `assets/img/${n}.webp`
		})
	})
}, 3000)

/* ================= VEIL: second dissolve, pearl -> cocoa ================= */
const veil = document.querySelector('.veil')
const veilDissolve = createDissolve(document.querySelector('.veil__canvas'), veil, '#3a2924', 0.45)
if (!veilDissolve) veil.classList.add('veil--fallback')
else {
	ScrollTrigger.create({
		trigger: veil,
		start: 'top bottom',
		end: 'bottom bottom',
		onUpdate: self => veilDissolve.set(self.progress * 1.1),
		onRefresh: self => veilDissolve.set(self.progress * 1.1),
	})
	gsap.fromTo(
		'.veil__word',
		{ color: '#7a5444' },
		{ color: '#e2cc93', ease: 'none', scrollTrigger: { trigger: veil, start: 'top 15%', end: '75% bottom', scrub: true } }
	)
}

if (!reduceMotion) {
	gsap.from('.veil__big', {
		yPercent: 40,
		opacity: 0,
		ease: 'none',
		scrollTrigger: { trigger: veil, start: 'top 90%', end: 'top 20%', scrub: true },
	})
	gsap.to('.cta__glitter', { rotate: 4, xPercent: -44, ease: 'none', scrollTrigger: { trigger: '.cta', start: 'top bottom', end: 'bottom top', scrub: true } })
}

/* ================= MAP: Google Maps only loads when asked (keeps scrolling light on phones) ================= */
const mapButton = document.querySelector('.map-load')
if (mapButton) {
	mapButton.addEventListener('click', () => {
		const frame = document.createElement('iframe')
		frame.src = mapButton.dataset.src
		frame.title = 'Mapa: Calle 41 #2-15, Tunja'
		frame.setAttribute('referrerpolicy', 'no-referrer-when-downgrade')
		mapButton.replaceWith(frame)
		frame.focus()
	})
}

/* ================= STAGGERED REVEALS: cards rise in groups as they enter (CSS transitions, compositor only) ================= */
if (!reduceMotion && 'IntersectionObserver' in window) {
	const items = [...document.querySelectorAll('.plan, .prices__group, .person, .lash, .menu__col, .place__map')]
	const seen = new Map()
	items.forEach(el => {
		const n = seen.get(el.parentElement) || 0
		seen.set(el.parentElement, n + 1)
		el.style.setProperty('--i', Math.min(n, 4))
		el.setAttribute('data-reveal', '')
	})
	const io = new IntersectionObserver(entries => {
		entries.forEach(entry => {
			if (!entry.isIntersecting) return
			entry.target.classList.add('is-in')
			io.unobserve(entry.target)
		})
	}, { rootMargin: '0px 0px -8% 0px' })
	items.forEach(el => io.observe(el))
	document.documentElement.classList.add('reveal-ready')
}

/* ================= CTA: gold dust that drifts along a slow wave and twinkles ================= */
;(() => {
	const canvas = document.querySelector('.cta__dust')
	if (!canvas) return
	const ctx = canvas.getContext('2d')
	const section = canvas.parentElement
	const dpr = Math.min(window.devicePixelRatio || 1, isSmallScreen ? 1.5 : 1.75)
	const golds = ['#e2cc93', '#c6a251', '#f6f2ee', '#d9bb73']
	// One soft dot per colour, drawn once and stamped many times
	const sprites = golds.map(color => {
		const c = document.createElement('canvas')
		c.width = c.height = 32
		const g = c.getContext('2d')
		const grad = g.createRadialGradient(16, 16, 0, 16, 16, 16)
		grad.addColorStop(0, color)
		grad.addColorStop(0.35, color + 'aa')
		grad.addColorStop(1, color + '00')
		g.fillStyle = grad
		g.fillRect(0, 0, 32, 32)
		return c
	})
	let w = 0, h = 0, dots = [], running = false, last = 0, t = Math.random() * 100
	const gauss = () => (Math.random() + Math.random() + Math.random() - 1.5) / 1.5
	function resize() {
		const r = section.getBoundingClientRect()
		if (Math.round(r.width) === w && Math.round(r.height) === h) return
		w = Math.round(r.width); h = Math.round(r.height)
		canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr)
		const count = Math.round(Math.min(isSmallScreen ? 170 : 380, (w * h) / 1500))
		dots = Array.from({ length: count }, () => ({
			x: Math.random(),
			off: gauss(),
			speed: 0.006 + Math.random() * 0.018,
			size: Math.random() < 0.08 ? 5 + Math.random() * 6 : 1.2 + Math.random() * 2.6,
			tw: 0.6 + Math.random() * 2.2,
			ph: Math.random() * Math.PI * 2,
			sprite: sprites[(Math.random() * sprites.length) | 0],
			base: 0.35 + Math.random() * 0.65,
		}))
		if (!running) draw(0)
	}
	const wave = (x, time) => 0.52 + 0.13 * Math.sin(x * 5.4 + time * 0.22) + 0.05 * Math.sin(x * 12.5 - time * 0.35)
	function draw(dt) {
		t += dt
		ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
		ctx.clearRect(0, 0, w, h)
		ctx.globalCompositeOperation = 'lighter'
		const spread = h * 0.16
		for (const d of dots) {
			d.x += d.speed * dt
			if (d.x > 1.05) d.x -= 1.1
			const y = wave(d.x, t) * h + d.off * spread * (0.7 + 0.3 * Math.sin(t * 0.3 + d.ph))
			const s = 0.5 + 0.5 * Math.sin(t * d.tw + d.ph)
			ctx.globalAlpha = d.base * (0.15 + 0.85 * s * s)
			const size = d.size * 2.4
			ctx.drawImage(d.sprite, d.x * w - size / 2, y - size / 2, size, size)
		}
		ctx.globalAlpha = 1
	}
	function frame(now) {
		if (!running) return
		const dt = Math.min((now - (last || now)) / 1000, 0.05)
		last = now
		draw(dt)
		requestAnimationFrame(frame)
	}
	resize()
	window.addEventListener('resize', resize)
	if (reduceMotion) return
	new IntersectionObserver(([entry]) => {
		if (entry.isIntersecting && !running) { running = true; last = 0; requestAnimationFrame(frame) }
		else if (!entry.isIntersecting) running = false
	}).observe(section)
	document.addEventListener('visibilitychange', () => { if (document.hidden) running = false })
})()

window.addEventListener('load', () => ScrollTrigger.refresh())
