// The 12 sticker illustrations. Each is Шантик (see Shantik.tsx) in a pose + a few props.
// All coordinates are in a 160×160 viewBox; the caption ribbon is added by <Sticker>.
import { Burst, Drop, MiniCard, P, Shantik, Sparkle, SW } from './Shantik'

export function YesArt() {
  return (
    <Shantik
      suit="H"
      tilt={-6}
      dy={-6}
      legs="jump"
      arms="cheer"
      eyes="happy"
      mouth="grin"
      behind={
        <>
          <Sparkle x={26} y={34} r={9} />
          <Sparkle x={142} y={88} r={7} fill={P.lav} />
          <Sparkle x={24} y={86} r={6} fill={P.mint} />
          <Burst x={134} y={34} r1={13} r2={21} angles={[-60, -20, 20]} />
        </>
      }
    />
  )
}

export function LolArt() {
  return (
    <Shantik
      suit="D"
      tilt={16}
      dx={2}
      arms="belly"
      eyes="laugh"
      mouth="laugh"
      face={
        <>
          <Drop x={57} y={52} s={0.75} rotate={-60} />
          <Drop x={103} y={52} s={0.75} rotate={60} />
        </>
      }
      behind={
        <g style={{ fontFamily: 'var(--font-display)' }} fontWeight={900}>
          <text x={10} y={40} fontSize={20} fill={P.lav} stroke={P.out} strokeWidth={5} paintOrder="stroke" transform="rotate(-14 20 34)">
            ха
          </text>
          <text x={118} y={30} fontSize={24} fill={P.amber} stroke={P.out} strokeWidth={5} paintOrder="stroke" transform="rotate(12 130 24)">
            ха!
          </text>
        </g>
      }
    />
  )
}

export function WowArt() {
  return (
    <Shantik
      suit="C"
      arms="shrug"
      eyes="wide"
      brows="raised"
      mouth="open"
      blush={false}
      behind={
        <>
          <Burst x={80} y={42} r1={30} r2={41} angles={[-150, -120, -90, -60, -30]} />
          <Sparkle x={20} y={110} r={6} fill={P.lav} />
        </>
      }
    />
  )
}

export function CryArt() {
  return (
    <Shantik
      suit="H"
      eyes="closed"
      brows="worried"
      mouth="cry"
      arms="down"
      behind={<ellipse cx={80} cy={130} rx={46} ry={7} fill={P.sky} stroke={P.out} strokeWidth={3} />}
      face={
        <>
          {/* tear streams */}
          <path d="M 66 64 C 62 76 66 88 60 104" fill="none" stroke={P.out} strokeWidth={9} strokeLinecap="round" />
          <path d="M 66 64 C 62 76 66 88 60 104" fill="none" stroke={P.sky} strokeWidth={4.5} strokeLinecap="round" />
          <path d="M 94 64 C 98 76 94 88 100 104" fill="none" stroke={P.out} strokeWidth={9} strokeLinecap="round" />
          <path d="M 94 64 C 98 76 94 88 100 104" fill="none" stroke={P.sky} strokeWidth={4.5} strokeLinecap="round" />
          <Drop x={46} y={58} s={0.7} rotate={-30} />
          <Drop x={114} y={58} s={0.7} rotate={30} />
        </>
      }
    />
  )
}

export function SweatArt() {
  return (
    <Shantik
      suit="D"
      tilt={-4}
      arms="hold"
      eyes="dot"
      brows="worried"
      mouth="wobbly"
      face={
        <>
          <Drop x={110} y={34} s={0.85} rotate={15} />
          <Drop x={121} y={50} s={0.6} rotate={25} />
        </>
      }
      held={
        <g>
          {/* way too many cards */}
          <MiniCard x={46} y={86} w={22} rotate={-34} suit="H" />
          <MiniCard x={55} y={82} w={22} rotate={-18} suit="C" />
          <MiniCard x={68} y={80} w={22} rotate={-4} suit="D" label="Т" />
          <MiniCard x={80} y={81} w={22} rotate={12} suit="S" />
          <MiniCard x={90} y={85} w={22} rotate={28} suit="H" label="К" />
        </g>
      }
    />
  )
}

export function SevenArt() {
  return (
    <Shantik
      suit="S"
      arms="hug"
      eyes="happy"
      mouth="smile"
      behind={
        <>
          <circle cx={80} cy={78} r={60} fill={P.amberHi} />
          <circle cx={80} cy={78} r={60} fill="none" stroke={P.amber} strokeWidth={5} strokeDasharray="2 12" strokeLinecap="round" />
          <Sparkle x={24} y={40} r={8} />
          <Sparkle x={138} y={36} r={7} fill={P.amberHi} />
          <Sparkle x={136} y={112} r={5} fill={P.lav} />
        </>
      }
      held={<MiniCard x={63} y={70} w={34} rotate={-8} suit="S" label="7" glow />}
    />
  )
}

export function DarkArt() {
  return (
    <Shantik
      suit="S"
      arms="hips"
      eyes="none"
      mouth="smirk"
      blush={false}
      behind={
        <>
          {/* moon + stars */}
          <path
            d="M 132 18 A 18 18 0 1 0 146 46 A 14 14 0 1 1 132 18 Z"
            fill={P.lav}
            stroke={P.out}
            strokeWidth={3}
            strokeLinejoin="round"
          />
          <Sparkle x={22} y={30} r={6} fill={P.lav} />
          <Sparkle x={30} y={118} r={5} fill={P.sky} />
        </>
      }
      face={
        <g>
          {/* sunglasses */}
          <path d="M 56 56 L 104 56" stroke={P.out} strokeWidth={4} strokeLinecap="round" />
          <rect x={58} y={54} width={20} height={13} rx={6} fill={P.out} />
          <rect x={82} y={54} width={20} height={13} rx={6} fill={P.out} />
          <path d="M 62 58 L 67 58" stroke={P.lav} strokeWidth={2.4} strokeLinecap="round" />
          <path d="M 86 58 L 91 58" stroke={P.lav} strokeWidth={2.4} strokeLinecap="round" />
        </g>
      }
    />
  )
}

export function TrumpArt() {
  return (
    <Shantik
      suit="C"
      arms="hips"
      eyes="happy"
      brows="proud"
      mouth="smile"
      behind={
        <>
          <Sparkle x={26} y={44} r={8} />
          <Sparkle x={136} y={52} r={6} fill={P.lav} />
        </>
      }
      front={
        <g transform="rotate(-8 80 18)">
          {/* crown */}
          <path
            d="M 58 26 L 54 4 L 68 15 L 80 -2 L 92 15 L 106 4 L 102 26 Z"
            fill={P.amber}
            stroke={P.out}
            strokeWidth={SW}
            strokeLinejoin="round"
          />
          <rect x={57} y={22} width={46} height={9} rx={4.5} fill={P.amberLo} stroke={P.out} strokeWidth={3} />
          <circle cx={80} cy={13} r={3.4} fill={P.pink} stroke={P.out} strokeWidth={2} />
          <circle cx={66} cy={18} r={2.6} fill={P.mint} stroke={P.out} strokeWidth={2} />
          <circle cx={94} cy={18} r={2.6} fill={P.sky} stroke={P.out} strokeWidth={2} />
        </g>
      }
    />
  )
}

export function HurryArt() {
  return (
    <Shantik
      suit="D"
      arms="watch"
      eyes="bored"
      brows="angry"
      mouth="flat"
      behind={
        <g style={{ fontFamily: 'var(--font-display)' }} fontWeight={900} stroke={P.out} strokeWidth={5} paintOrder="stroke">
          <text x={112} y={40} fontSize={16} fill={P.lav}>
            z
          </text>
          <text x={124} y={28} fontSize={20} fill={P.lav}>
            z
          </text>
          <text x={138} y={16} fontSize={24} fill={P.lav}>
            z
          </text>
        </g>
      }
      front={
        <g>
          {/* wristwatch on the right wrist */}
          <rect x={99} y={90} width={16} height={16} rx={5} fill={P.amber} stroke={P.out} strokeWidth={3} />
          <path d="M 107 93.5 L 107 98 L 110 99.5" fill="none" stroke={P.out} strokeWidth={2.2} strokeLinecap="round" />
          {/* tap lines */}
          <Burst x={96} y={90} r1={8} r2={14} angles={[-150, -120]} color={P.amberHi} />
        </g>
      }
    />
  )
}

export function ClapArt() {
  return (
    <Shantik
      suit="H"
      arms="clap"
      eyes="happy"
      mouth="grin"
      behind={
        <>
          <Sparkle x={28} y={36} r={7} fill={P.lav} />
          <Sparkle x={136} y={34} r={8} />
        </>
      }
      front={
        <>
          <Burst x={80} y={96} r1={16} r2={25} angles={[160, -175, 20, -5]} />
        </>
      }
    />
  )
}

export function FacepalmArt() {
  return (
    <Shantik
      suit="C"
      tilt={-8}
      arms="face"
      eyes="closed"
      brows="worried"
      mouth="wobbly"
      behind={
        <g>
          {/* sigh puff */}
          <path
            d="M 18 46 a 9 9 0 0 1 14 -10 a 10 10 0 0 1 18 2 a 8 8 0 0 1 2 15 l -30 0 a 8 8 0 0 1 -4 -7 Z"
            fill={P.lav}
            stroke={P.out}
            strokeWidth={3}
            strokeLinejoin="round"
          />
        </g>
      }
      front={
        <>
          {/* the palm over the eye: a bigger hand */}
          <g transform="rotate(-12 84 58)">
            <rect x={64} y={50} width={38} height={17} rx={8.5} fill={P.cream} stroke={P.out} strokeWidth={SW} />
            <path d="M 72 54 L 72 63 M 80 53 L 80 64 M 88 53 L 88 64" stroke={P.out} strokeWidth={2.2} strokeLinecap="round" opacity={0.45} />
          </g>
        </>
      }
    />
  )
}

export function LuckArt() {
  return (
    <Shantik
      suit="H"
      tilt={4}
      arms="wave"
      eyes="wink"
      mouth="grin"
      behind={
        <>
          <Sparkle x={24} y={40} r={8} />
          <Sparkle x={30} y={104} r={5} fill={P.lav} />
        </>
      }
      front={
        <g transform="translate(134 34)">
          {/* four-leaf clover in the raised hand */}
          <path d="M 0 6 Q 4 16 0 26" fill="none" stroke={P.out} strokeWidth={6} strokeLinecap="round" />
          <path d="M 0 6 Q 4 16 0 26" fill="none" stroke={P.mint} strokeWidth={2.5} strokeLinecap="round" />
          {[0, 90, 180, 270].map((r) => (
            <path
              key={r}
              transform={`rotate(${r + 45})`}
              d="M 0 0 C -3 -6 -10 -8 -10 -13 C -10 -18 -4 -19 0 -14 C 4 -19 10 -18 10 -13 C 10 -8 3 -6 0 0 Z"
              fill={P.mint}
              stroke={P.out}
              strokeWidth={2.8}
              strokeLinejoin="round"
            />
          ))}
          <circle r={2.4} fill={P.amber} />
        </g>
      }
    />
  )
}
