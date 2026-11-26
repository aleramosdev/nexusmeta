import React from 'react';
import { motion } from 'motion/react';
import {
  Activity,
  AddCircle,
  ArrowDown2,
  ArrowLeft2,
  ArrowRight2,
  Book1,
  Brush2,
  CalendarTick,
  Camera,
  CardPos,
  Clock,
  CloseCircle,
  Code1,
  Copy,
  CopySuccess,
  Cpu,
  CpuCharge,
  CpuSetting,
  Crown1,
  Danger,
  Discover,
  DocumentText,
  DollarCircle,
  Eye,
  EyeSlash,
  Flash,
  Folder2,
  FolderAdd,
  FolderOpen,
  Global,
  KeySquare,
  Link21,
  Lock1,
  LoginCurve,
  LogoutCurve,
  Magicpen,
  Menu,
  Message2,
  MessageCircle,
  Mobile,
  MobileProgramming,
  Moon,
  People,
  Refresh2,
  SearchNormal1,
  Send2,
  Setting2,
  ShieldCross,
  ShieldSecurity,
  ShieldTick,
  SidebarLeft,
  SidebarRight,
  Sun1,
  TickCircle,
  Trash,
  Unlock,
  UserTick,
  Wallet3,
  Award,
  CallSlash,
  CardCoin,
  Chart21,
  DocumentDownload,
  DocumentUpload,
  Gallery,
  GallerySlash,
  Game,
  Gift,
  Heart,
  MedalStar,
  Messages2,
  Microphone2,
  MicrophoneSlash,
  NoteText,
  Notification,
  PauseCircle,
  SecurityUser,
  Share,
  ShieldSearch,
  ShieldSlash,
  Shop,
  Star1,
  Tag,
  TicketDiscount,
  UsdCoin,
  VideoSlash,
  VolumeHigh,
  VolumeSlash,
  Warning2,
  type IconProps,
} from 'iconsax-react';

export const ICONSAX_REGISTRY = {
  activity: Activity,
  add: AddCircle,
  arrowDown: ArrowDown2,
  arrowLeft: ArrowLeft2,
  arrowRight: ArrowRight2,
  book: Book1,
  brush: Brush2,
  calendar: CalendarTick,
  camera: Camera,
  card: CardPos,
  clock: Clock,
  close: CloseCircle,
  code: Code1,
  copy: Copy,
  copySuccess: CopySuccess,
  cpu: Cpu,
  cpuCharge: CpuCharge,
  cpuSetting: CpuSetting,
  crown: Crown1,
  danger: Danger,
  compass: Discover,
  discover: Discover,
  document: DocumentText,
  dollar: DollarCircle,
  eye: Eye,
  eyeSlash: EyeSlash,
  flash: Flash,
  folder: Folder2,
  folderAdd: FolderAdd,
  folderOpen: FolderOpen,
  global: Global,
  key: KeySquare,
  link: Link21,
  lock: Lock1,
  login: LoginCurve,
  logout: LogoutCurve,
  magic: Magicpen,
  menu: Menu,
  message: MessageCircle,
  message2: Message2,
  mobile: Mobile,
  mobileProg: MobileProgramming,
  moon: Moon,
  people: People,
  refresh: Refresh2,
  search: SearchNormal1,
  send: Send2,
  setting: Setting2,
  shieldCross: ShieldCross,
  shieldSecurity: ShieldSecurity,
  shieldTick: ShieldTick,
  sidebarLeft: SidebarLeft,
  sidebarRight: SidebarRight,
  sun: Sun1,
  tickCircle: TickCircle,
  trash: Trash,
  unlock: Unlock,
  userTick: UserTick,
  wallet: Wallet3,
  award: Award,
  callSlash: CallSlash,
  cardCoin: CardCoin,
  chart: Chart21,
  coin: UsdCoin,
  download: DocumentDownload,
  upload: DocumentUpload,
  image: Gallery,
  gallery: Gallery,
  gallerySlash: GallerySlash,
  game: Game,
  gift: Gift,
  heart: Heart,
  medal: MedalStar,
  messages: Messages2,
  microphone: Microphone2,
  micSlash: MicrophoneSlash,
  note: NoteText,
  notification: Notification,
  pause: PauseCircle,
  securityUser: SecurityUser,
  share: Share,
  shieldSearch: ShieldSearch,
  shieldSlash: ShieldSlash,
  shop: Shop,
  star: Star1,
  tag: Tag,
  ticket: TicketDiscount,
  videoSlash: VideoSlash,
  volumeHigh: VolumeHigh,
  volumeSlash: VolumeSlash,
  warning: Warning2,
} as const;

export type IconsaxName = keyof typeof ICONSAX_REGISTRY;

export type IconMotionPreset = 'pop' | 'wiggle' | 'pulse' | 'spin' | 'float' | 'bounce';

interface AnimatedIconsaxProps {
  name: IconsaxName;
  size?: number;
  variant?: IconProps['variant'];
  color?: string;
  className?: string;
  preset?: IconMotionPreset;
  active?: boolean;
  spinning?: boolean;
}

export function AnimatedIconsax({
  name,
  size = 18,
  variant = 'Linear',
  color = 'currentColor',
  className = '',
  preset = 'pop',
  active = false,
  spinning = false,
}: AnimatedIconsaxProps) {
  const IconComp = (ICONSAX_REGISTRY[name] || Warning2) as React.ComponentType<IconProps>;

  if (spinning) {
    return (
      <motion.span
        className={`inline-flex items-center justify-center shrink-0 ${className}`}
        animate={{ rotate: 360 }}
        transition={{ repeat: Infinity, duration: 1, ease: 'linear' }}
      >
        <IconComp size={size} variant={variant} color={color} />
      </motion.span>
    );
  }

  const hoverVariants: Record<IconMotionPreset, Record<string, any>> = {
    pop: { scale: 1.12 },
    wiggle: { rotate: -6, scale: 1.08 },
    pulse: { scale: 1.1 },
    spin: { rotate: 90 },
    float: { y: -1.5 },
    bounce: { y: -2 },
  };

  return (
    <motion.span
      aria-hidden="true"
      className={`inline-flex items-center justify-center shrink-0 ${className}`}
      whileHover={hoverVariants[preset]}
      animate={active ? { scale: 1.04 } : undefined}
      transition={{ type: 'spring', stiffness: 420, damping: 24 }}
    >
      <IconComp size={size} variant={variant} color={color} />
    </motion.span>
  );
}
