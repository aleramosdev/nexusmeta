import React, { useState } from 'react';
import { motion } from 'motion/react';

export interface AnimatedIconProps {
  size?: number | string;
  className?: string;
  color?: string;
}

/**
 * Lucide Animated Home Icon
 * Micro-animação: O teto da casa expande suavemente e a base acomoda com spring no hover
 */
export const HomeAnimated: React.FC<AnimatedIconProps> = ({ size = 20, className = '', color = 'currentColor' }) => {
  const [isHovered, setIsHovered] = useState(false);

  return (
    <div
      className={`inline-flex items-center justify-center cursor-pointer select-none ${className}`}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
    >
      <motion.svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        stroke={color}
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        animate={{
          scale: isHovered ? 1.08 : 1,
          y: isHovered ? -1.5 : 0,
        }}
        transition={{ type: 'spring', stiffness: 350, damping: 20 }}
      >
        <motion.path
          d="m3 9 9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"
          animate={{
            pathLength: isHovered ? [0.95, 1] : 1,
          }}
          transition={{ duration: 0.3 }}
        />
        <motion.polyline
          points="9 22 9 12 15 12 15 22"
          animate={{
            y: isHovered ? [0, -1, 0] : 0,
          }}
          transition={{ duration: 0.4 }}
        />
      </motion.svg>
    </div>
  );
};

/**
 * Lucide Animated Send Icon (Avião de papel)
 * Micro-animação: Inclinação aerodinâmica e avanço suave ao passar o mouse
 */
export const SendAnimated: React.FC<AnimatedIconProps> = ({ size = 20, className = '', color = 'currentColor' }) => {
  const [isHovered, setIsHovered] = useState(false);

  return (
    <div
      className={`inline-flex items-center justify-center cursor-pointer select-none ${className}`}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
    >
      <motion.svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        stroke={color}
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        animate={{
          x: isHovered ? 3 : 0,
          y: isHovered ? -3 : 0,
          rotate: isHovered ? -8 : 0,
        }}
        transition={{ type: 'spring', stiffness: 400, damping: 18 }}
      >
        <path d="M14.536 21.686a.5.5 0 0 0 .937-.024l6.5-19a.496.496 0 0 0-.635-.635l-19 6.5a.5.5 0 0 0-.024.937l7.93 3.18a2 2 0 0 1 1.112 1.11z" />
        <motion.path
          d="m21.854 2.147-10.94 10.94"
          animate={{
            opacity: isHovered ? [0.5, 1] : 1,
          }}
        />
      </motion.svg>
    </div>
  );
};

/**
 * Lucide Animated Megaphone / Campanhas Icon
 * Micro-animação: Megafone dá um pequeno impulso e as ondas sonoras vibram
 */
export const MegaphoneAnimated: React.FC<AnimatedIconProps> = ({ size = 20, className = '', color = 'currentColor' }) => {
  const [isHovered, setIsHovered] = useState(false);

  return (
    <div
      className={`inline-flex items-center justify-center cursor-pointer select-none ${className}`}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
    >
      <motion.svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        stroke={color}
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        animate={{
          rotate: isHovered ? [-2, 3, -1, 0] : 0,
        }}
        transition={{ duration: 0.5 }}
      >
        <path d="m3 11 18-5v12L3 14v-3z" />
        <path d="M11.6 16.8a3 3 0 1 1-5.8-1.6" />
        <motion.path
          d="M19 8c1.5 1.2 2 2.7 2 4s-.5 2.8-2 4"
          animate={{
            opacity: isHovered ? [0.3, 1, 0.7, 1] : 0.8,
            x: isHovered ? [0, 1.5, 0] : 0,
          }}
          transition={{ duration: 0.6, repeat: isHovered ? Infinity : 0 }}
        />
      </motion.svg>
    </div>
  );
};

/**
 * Lucide Animated ShieldCheck / Segurança Icon
 * Micro-animação: Escudo pulsa e o checkmark desenha no interior
 */
export const ShieldCheckAnimated: React.FC<AnimatedIconProps> = ({ size = 20, className = '', color = 'currentColor' }) => {
  const [isHovered, setIsHovered] = useState(false);

  return (
    <div
      className={`inline-flex items-center justify-center cursor-pointer select-none ${className}`}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
    >
      <motion.svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        stroke={color}
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        animate={{
          scale: isHovered ? 1.1 : 1,
        }}
        transition={{ type: 'spring', stiffness: 350, damping: 20 }}
      >
        <path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z" />
        <motion.path
          d="m9 12 2 2 4-4"
          animate={{
            pathLength: isHovered ? [0, 1] : 1,
            opacity: isHovered ? [0.4, 1] : 1,
          }}
          transition={{ duration: 0.35, ease: 'easeOut' }}
        />
      </motion.svg>
    </div>
  );
};

/**
 * Lucide Animated Smartphone / Conexão WhatsApp Icon
 * Micro-animação: Vibração suave do aparelho e botão home pulsando
 */
export const SmartphoneAnimated: React.FC<AnimatedIconProps> = ({ size = 20, className = '', color = 'currentColor' }) => {
  const [isHovered, setIsHovered] = useState(false);

  return (
    <div
      className={`inline-flex items-center justify-center cursor-pointer select-none ${className}`}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
    >
      <motion.svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        stroke={color}
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        animate={{
          rotate: isHovered ? [0, -4, 4, -3, 3, 0] : 0,
        }}
        transition={{ duration: 0.5 }}
      >
        <rect width="14" height="20" x="5" y="2" rx="2" ry="2" />
        <motion.path
          d="M12 18h.01"
          animate={{
            scale: isHovered ? [1, 1.4, 1] : 1,
          }}
          transition={{ duration: 0.4 }}
        />
      </motion.svg>
    </div>
  );
};

/**
 * Lucide Animated Users / Grupos Icon
 * Micro-animação: Usuários se aproximam em perspectiva com spring
 */
export const UsersAnimated: React.FC<AnimatedIconProps> = ({ size = 20, className = '', color = 'currentColor' }) => {
  const [isHovered, setIsHovered] = useState(false);

  return (
    <div
      className={`inline-flex items-center justify-center cursor-pointer select-none ${className}`}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
    >
      <motion.svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        stroke={color}
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <motion.path
          d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"
          animate={{
            y: isHovered ? [0, -1, 0] : 0,
          }}
          transition={{ duration: 0.3 }}
        />
        <circle cx="9" cy="7" r="4" />
        <motion.path
          d="M22 21v-2a4 4 0 0 0-3-3.87"
          animate={{
            x: isHovered ? -1 : 0,
          }}
          transition={{ type: 'spring', stiffness: 300, damping: 20 }}
        />
        <motion.path
          d="M16 3.13a4 4 0 0 1 0 7.75"
          animate={{
            x: isHovered ? -1 : 0,
          }}
          transition={{ type: 'spring', stiffness: 300, damping: 20 }}
        />
      </motion.svg>
    </div>
  );
};

/**
 * Lucide Animated Calendar / Listas e Horários Icon
 * Micro-animação: O topo do calendário salta suavemente com os pinos
 */
export const CalendarAnimated: React.FC<AnimatedIconProps> = ({ size = 20, className = '', color = 'currentColor' }) => {
  const [isHovered, setIsHovered] = useState(false);

  return (
    <div
      className={`inline-flex items-center justify-center cursor-pointer select-none ${className}`}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
    >
      <motion.svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        stroke={color}
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        animate={{
          y: isHovered ? -2 : 0,
        }}
        transition={{ type: 'spring', stiffness: 400, damping: 20 }}
      >
        <path d="M8 2v4" />
        <path d="M16 2v4" />
        <rect width="18" height="18" x="3" y="4" rx="2" />
        <motion.path
          d="M3 10h18"
          animate={{
            opacity: isHovered ? [0.6, 1] : 1,
          }}
        />
      </motion.svg>
    </div>
  );
};

/**
 * Lucide Animated ListOrdered / Fila de Envios Icon
 * Micro-animação: Linhas alternam preenchimento simulando processamento sequencial
 */
export const ListOrderedAnimated: React.FC<AnimatedIconProps> = ({ size = 20, className = '', color = 'currentColor' }) => {
  const [isHovered, setIsHovered] = useState(false);

  return (
    <div
      className={`inline-flex items-center justify-center cursor-pointer select-none ${className}`}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
    >
      <motion.svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        stroke={color}
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <line x1="10" x2="21" y1="6" y2="6" />
        <motion.line
          x1="10"
          x2="21"
          y1="12"
          y2="12"
          animate={{
            x: isHovered ? [0, 2, 0] : 0,
          }}
          transition={{ duration: 0.3, delay: 0.1 }}
        />
        <motion.line
          x1="10"
          x2="21"
          y1="18"
          y2="18"
          animate={{
            x: isHovered ? [0, 3, 0] : 0,
          }}
          transition={{ duration: 0.3, delay: 0.2 }}
        />
        <path d="M4 6h1v4" />
        <path d="M4 10h2" />
        <path d="M6 18H4c0-1 2-2 2-3s-1-1.5-2-1" />
      </motion.svg>
    </div>
  );
};

/**
 * Lucide Animated Clock / Histórico Icon
 * Micro-animação: Ponteiro das horas e minutos giram continuamente no hover
 */
export const ClockAnimated: React.FC<AnimatedIconProps> = ({ size = 20, className = '', color = 'currentColor' }) => {
  const [isHovered, setIsHovered] = useState(false);

  return (
    <div
      className={`inline-flex items-center justify-center cursor-pointer select-none ${className}`}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
    >
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        stroke={color}
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <circle cx="12" cy="12" r="10" />
        <motion.polyline
          points="12 6 12 12 16 14"
          animate={{
            rotate: isHovered ? 360 : 0,
          }}
          style={{ originX: '12px', originY: '12px' }}
          transition={{ duration: 1.2, ease: 'easeInOut' }}
        />
      </svg>
    </div>
  );
};

/**
 * Lucide Animated Bell / Notificações Icon
 * Micro-animação: O sino balança de um lado para o outro como badalo
 */
export const BellAnimated: React.FC<AnimatedIconProps> = ({ size = 20, className = '', color = 'currentColor' }) => {
  const [isHovered, setIsHovered] = useState(false);

  return (
    <div
      className={`inline-flex items-center justify-center cursor-pointer select-none ${className}`}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
    >
      <motion.svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        stroke={color}
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        animate={{
          rotate: isHovered ? [0, -14, 14, -8, 8, -3, 3, 0] : 0,
        }}
        style={{ originX: '12px', originY: '2px' }}
        transition={{ duration: 0.6 }}
      >
        <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
        <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
      </motion.svg>
    </div>
  );
};

/**
 * Lucide Animated Settings / Configurações Icon
 * Micro-animação: Engrenagem gira com desaceleração orgânica
 */
export const SettingsAnimated: React.FC<AnimatedIconProps> = ({ size = 20, className = '', color = 'currentColor' }) => {
  const [isHovered, setIsHovered] = useState(false);

  return (
    <div
      className={`inline-flex items-center justify-center cursor-pointer select-none ${className}`}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
    >
      <motion.svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        stroke={color}
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        animate={{
          rotate: isHovered ? 90 : 0,
        }}
        transition={{ type: 'spring', stiffness: 200, damping: 15 }}
      >
        <path d="M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z" />
        <circle cx="12" cy="12" r="3" />
      </motion.svg>
    </div>
  );
};

/**
 * Lucide Animated Sparkles / IA & Criatividade Icon
 * Micro-animação: Estrelas pulsam com brilho e bounce
 */
export const SparklesAnimated: React.FC<AnimatedIconProps> = ({ size = 20, className = '', color = 'currentColor' }) => {
  const [isHovered, setIsHovered] = useState(false);

  return (
    <div
      className={`inline-flex items-center justify-center cursor-pointer select-none ${className}`}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
    >
      <motion.svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        stroke={color}
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        animate={{
          scale: isHovered ? [1, 1.15, 1.05] : 1,
        }}
        transition={{ duration: 0.4 }}
      >
        <motion.path
          d="m12 3-1.912 5.813a2 2 0 0 1-1.275 1.275L3 12l5.813 1.912a2 2 0 0 1 1.275 1.275L12 21l1.912-5.813a2 2 0 0 1 1.275-1.275L21 12l-5.813-1.912a2 2 0 0 1-1.275-1.275L12 3Z"
          animate={{
            rotate: isHovered ? [0, 10, -10, 0] : 0,
          }}
          transition={{ duration: 0.6 }}
        />
        <motion.path
          d="M5 3v4"
          animate={{ opacity: isHovered ? [0.3, 1, 0.5] : 0.8 }}
          transition={{ duration: 0.4 }}
        />
        <motion.path
          d="M19 17v4"
          animate={{ opacity: isHovered ? [0.3, 1, 0.5] : 0.8 }}
          transition={{ duration: 0.4, delay: 0.1 }}
        />
      </motion.svg>
    </div>
  );
};

/**
 * Lucide Animated BarChart3 / Métricas Icon
 * Micro-animação: Barras sobem em cascata com spring physics
 */
export const BarChartAnimated: React.FC<AnimatedIconProps> = ({ size = 20, className = '', color = 'currentColor' }) => {
  const [isHovered, setIsHovered] = useState(false);

  return (
    <div
      className={`inline-flex items-center justify-center cursor-pointer select-none ${className}`}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
    >
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        stroke={color}
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <motion.path
          d="M3 3v18h18"
          animate={{ opacity: isHovered ? [0.7, 1] : 1 }}
        />
        <motion.path
          d="M18 17V9"
          animate={{
            scaleY: isHovered ? [1, 1.25, 1] : 1,
          }}
          style={{ originY: '17px' }}
          transition={{ duration: 0.4, delay: 0.2 }}
        />
        <motion.path
          d="M13 17V5"
          animate={{
            scaleY: isHovered ? [1, 1.35, 1] : 1,
          }}
          style={{ originY: '17px' }}
          transition={{ duration: 0.4, delay: 0.1 }}
        />
        <motion.path
          d="M8 17v-3"
          animate={{
            scaleY: isHovered ? [1, 1.45, 1] : 1,
          }}
          style={{ originY: '17px' }}
          transition={{ duration: 0.4 }}
        />
      </svg>
    </div>
  );
};

/**
 * Lucide Animated Key / Tokens e Chaves Icon
 * Micro-animação: A chave gira e avança suavemente simulando abertura de fechadura
 */
export const KeyAnimated: React.FC<AnimatedIconProps> = ({ size = 20, className = '', color = 'currentColor' }) => {
  const [isHovered, setIsHovered] = useState(false);

  return (
    <div
      className={`inline-flex items-center justify-center cursor-pointer select-none ${className}`}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
    >
      <motion.svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        stroke={color}
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        animate={{
          rotate: isHovered ? [0, -15, 0] : 0,
          x: isHovered ? 2 : 0,
        }}
        transition={{ type: 'spring', stiffness: 350, damping: 20 }}
      >
        <path d="m15.5 7.5 2.3 2.3a1 1 0 0 0 1.4 0l2.1-2.1a1 1 0 0 0 0-1.4L19 4" />
        <path d="m21 2-9.6 9.6" />
        <circle cx="7.5" cy="15.5" r="5.5" />
      </motion.svg>
    </div>
  );
};

/**
 * Lucide Animated Globe / Conexões Globais Icon
 * Micro-animação: As linhas equatoriais giram com profundidade esférica
 */
export const GlobeAnimated: React.FC<AnimatedIconProps> = ({ size = 20, className = '', color = 'currentColor' }) => {
  const [isHovered, setIsHovered] = useState(false);

  return (
    <div
      className={`inline-flex items-center justify-center cursor-pointer select-none ${className}`}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
    >
      <motion.svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        stroke={color}
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        animate={{
          rotate: isHovered ? 360 : 0,
        }}
        transition={{ duration: 8, ease: 'linear', repeat: isHovered ? Infinity : 0 }}
      >
        <circle cx="12" cy="12" r="10" />
        <path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20" />
        <path d="M2 12h20" />
      </motion.svg>
    </div>
  );
};

/**
 * Lucide Animated QrCode / Escanear WhatsApp Icon
 * Micro-animação: Escaneamento com feixe de luz passando suavemente
 */
export const QrCodeAnimated: React.FC<AnimatedIconProps> = ({ size = 20, className = '', color = 'currentColor' }) => {
  const [isHovered, setIsHovered] = useState(false);

  return (
    <div
      className={`inline-flex items-center justify-center cursor-pointer select-none ${className}`}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
    >
      <motion.svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        stroke={color}
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        animate={{
          scale: isHovered ? 1.08 : 1,
        }}
        transition={{ type: 'spring', stiffness: 350, damping: 20 }}
      >
        <rect width="5" height="5" x="3" y="3" rx="1" />
        <rect width="5" height="5" x="16" y="3" rx="1" />
        <rect width="5" height="5" x="3" y="16" rx="1" />
        <path d="M21 16h-3a2 2 0 0 0-2 2v3" />
        <path d="M21 21v.01" />
        <path d="M12 7v3a2 2 0 0 1-2 2H7" />
        <path d="M3 12h.01" />
        <path d="M12 3h.01" />
        <path d="M12 16v.01" />
        <path d="M16 12h1" />
        <path d="M21 12v.01" />
        <path d="M12 21v-1" />
      </motion.svg>
    </div>
  );
};

/**
 * Lucide Animated Cpu / Aquecimento & IA Icon
 * Micro-animação: O núcleo pulsa e os pinos de dados brilham
 */
export const CpuAnimated: React.FC<AnimatedIconProps> = ({ size = 20, className = '', color = 'currentColor' }) => {
  const [isHovered, setIsHovered] = useState(false);

  return (
    <div
      className={`inline-flex items-center justify-center cursor-pointer select-none ${className}`}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
    >
      <motion.svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        stroke={color}
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <motion.rect
          width="16"
          height="16"
          x="4"
          y="4"
          rx="2"
          animate={{
            scale: isHovered ? [1, 1.05, 1] : 1,
          }}
          transition={{ duration: 0.5 }}
        />
        <rect width="6" height="6" x="9" y="9" rx="1" />
        <path d="M15 2v2" />
        <path d="M15 20v2" />
        <path d="M2 15h2" />
        <path d="M2 9h2" />
        <path d="M20 15h2" />
        <path d="M20 9h2" />
        <path d="M9 2v2" />
        <path d="M9 20v2" />
      </motion.svg>
    </div>
  );
};

/**
 * Lucide Animated LogOut / Sair Icon
 * Micro-animação: A porta se abre e a seta avança para fora
 */
export const LogOutAnimated: React.FC<AnimatedIconProps> = ({ size = 20, className = '', color = 'currentColor' }) => {
  const [isHovered, setIsHovered] = useState(false);

  return (
    <div
      className={`inline-flex items-center justify-center cursor-pointer select-none ${className}`}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
    >
      <motion.svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        stroke={color}
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
        <motion.polyline
          points="16 17 21 12 16 7"
          animate={{
            x: isHovered ? 4 : 0,
          }}
          transition={{ type: 'spring', stiffness: 400, damping: 18 }}
        />
        <motion.line
          x1="21"
          x2="9"
          y1="12"
          y2="12"
          animate={{
            x2: isHovered ? 13 : 9,
          }}
          transition={{ type: 'spring', stiffness: 400, damping: 18 }}
        />
      </motion.svg>
    </div>
  );
};
