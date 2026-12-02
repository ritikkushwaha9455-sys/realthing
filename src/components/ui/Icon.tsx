import {
  Activity, SquarePlay, Aperture, ArrowUpDown, Camera, ChartLine, ChevronLeft, Database, ExternalLink, Filter, HardDrive, Info, Mic, MicOff, Square, SwitchCamera, Zap,
  AlignCenter, AlignLeft, AlignRight, ArrowLeft, ArrowRight, ArrowUp, AtSign, ChevronsDown, ChevronsUp, Hash, Image, MessageCircleQuestion, Redo2, SlidersHorizontal, Sticker, Timer, Type, Asterisk, Ban, Bell, BellOff, Bookmark, CalendarDays, Check, CheckCheck, ChevronDown, ChevronRight, ChevronUp, Link2, CircleAlert,
  CircleUserRound, Clapperboard, Clock, Cloud, CloudOff, Compass, Copy, Download, Ellipsis, Eye, EyeOff, FileText, Flag, Heart,
  House, ImagePlus, Images, KeyRound, LayoutDashboard, Leaf, ListChecks, LoaderCircle, Lock, LogIn, LogOut, Mail, MapPin,
  Maximize, Menu, MessageCircle, MessagesSquare, Reply, Monitor, Paperclip, Moon, MousePointerClick, Music2, Pause, Pencil, Play, Plus, RefreshCw,
  Search, SearchX, Send, Settings, ShieldCheck, Smartphone, Smile, SquarePen, SquarePlus, Sun, Trash2, TriangleAlert,
  Undo2, Upload, UserCheck, UserPlus, UserRound, UserSearch, UserX, Users, Video, Vote, Volume2, VolumeX, X,
  Share,
  type LucideIcon,
} from 'lucide-react';

/** Icon names used across the app → Lucide icons (consistent 1.9px stroke, crisp SVG, no web font). */
const ICONS: Record<string, LucideIcon> = {
  account_circle: CircleUserRound,
  add: Plus,
  activity: Activity,
  reels: SquarePlay,
  camera: Camera,
  chevron_left: ChevronLeft,
  database: Database,
  external: ExternalLink,
  filter: Filter,
  hard_drive: HardDrive,
  info: Info,
  insights: ChartLine,
  mic: Mic,
  mic_off: MicOff,
  sort: ArrowUpDown,
  stop: Square,
  stories: Aperture,
  switch_camera: SwitchCamera,
  warning: TriangleAlert,
  zap: Zap,
  align_center: AlignCenter,
  align_left: AlignLeft,
  align_right: AlignRight,
  bring_forward: ChevronsUp,
  countdown: Timer,
  hashtag: Hash,
  image: Image,
  mention: AtSign,
  question: MessageCircleQuestion,
  redo: Redo2,
  send_backward: ChevronsDown,
  sticker: Sticker,
  text_fields: Type,
  tune: SlidersHorizontal,
  undo: Undo2,
  add_photo: ImagePlus,
  add_poll: ListChecks,
  add_song: Music2,
  add_video: Video,
  ads_click: MousePointerClick,
  arrow_back: ArrowLeft,
  arrow_forward: ArrowRight,
  arrow_upward: ArrowUp,
  article: FileText,
  asterisk: Asterisk,
  attach: Paperclip,
  block: Ban,
  badge: UserCheck,
  ballot: ListChecks,
  bookmark: Bookmark,
  calendar_today: CalendarDays,
  chat_bubble_outline: MessageCircle,
  check: Check,
  chevron_right: ChevronRight,
  close: X,
  content_copy: Copy,
  delivered: CheckCheck,
  cloud: Cloud,
  cloud_off: CloudOff,
  create: SquarePlus,
  dark_mode: Moon,
  dashboard: LayoutDashboard,
  delete: Trash2,
  description: FileText,
  devices: Monitor,
  diversity_3: Users,
  download: Download,
  eco: Leaf,
  edit: Pencil,
  edit_note: SquarePen,
  emoji: Smile,
  error: CircleAlert,
  expand_less: ChevronUp,
  expand_more: ChevronDown,
  explore: Search,
  explore_off: Compass,
  favorite: Heart,
  flag: Flag,
  fullscreen: Maximize,
  group: Users,
  home: House,
  how_to_reg: UserCheck,
  how_to_vote: Vote,
  ios_share: Send,
  apple_share: Share, // Safari's Share button: square with an arrow up
  upload: Upload,
  key: KeyRound,
  link: Link2,
  light_mode: Sun,
  location_on: MapPin,
  lock: Lock,
  login: LogIn,
  logout: LogOut,
  mail: Mail,
  menu: Menu,
  messages: MessagesSquare,
  more: Ellipsis,
  movie: Clapperboard,
  music_note: Music2,
  new_message: SquarePen,
  notifications: Bell,
  notifications_off: BellOff,
  pause: Pause,
  person: UserRound,
  person_add: UserPlus,
  person_off: UserX,
  person_search: UserSearch,
  photo_library: Images,
  play_arrow: Play,
  progress_activity: LoaderCircle,
  refresh: RefreshCw,
  reply: Reply,
  schedule: Clock,
  search: Search,
  search_off: SearchX,
  seen: CheckCheck,
  settings: Settings,
  settings_alert: TriangleAlert,
  shield_person: ShieldCheck,
  smartphone: Smartphone,
  unsend: Undo2,
  verified_user: ShieldCheck,
  visibility: Eye,
  visibility_off: EyeOff,
  volume_off: VolumeX,
  volume_up: Volume2,
};

interface IconProps {
  name: string;
  /** Size comes from the font size, e.g. "text-[18px]". */
  className?: string;
  filled?: boolean;
  /** Line thickness (default 1.9). */
  strokeWidth?: number;
}

/** Decorative icon: always give the surrounding button or link a label. */
export function Icon({ name, className = '', filled = false, strokeWidth = 1.9 }: IconProps) {
  const Component = ICONS[name] ?? CircleAlert;
  if (import.meta.env.DEV && !ICONS[name]) console.warn(`Unknown icon "${name}"`);
  return (
    <Component
      size="1em"
      strokeWidth={strokeWidth}
      fill={filled ? 'currentColor' : 'none'}
      aria-hidden="true"
      focusable="false"
      className={`inline-block shrink-0 align-middle ${className}`}
    />
  );
}

export const ICON_NAMES = Object.keys(ICONS);
