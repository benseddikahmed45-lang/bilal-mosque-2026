import { useState } from 'react';
import { User } from 'lucide-react';

interface StudentAvatarProps {
  name: string;
  photo?: string;
  size?: 'sm' | 'md' | 'lg';
}

export function StudentAvatar({ name, photo, size = 'md' }: StudentAvatarProps) {
  const [imgError, setImgError] = useState(false);

  const dims =
    size === 'lg'
      ? 'w-16 h-16 text-xl'
      : size === 'sm'
      ? 'w-9 h-9 text-sm'
      : 'w-11 h-11 text-base';

  if (photo && !imgError) {
    return (
      <img
        src={photo}
        alt={name}
        referrerPolicy="no-referrer"
        onError={() => setImgError(true)}
        className={`${dims} rounded-full object-cover border border-[#b68d40]/60 bg-slate-100 shrink-0`}
      />
    );
  }

  const initial = name.trim().charAt(0);
  return (
    <span
      className={`${dims} rounded-full bg-[#0b4f35] text-white font-bold inline-flex items-center justify-center border border-[#b68d40]/50 shrink-0`}
      aria-hidden="true"
    >
      {initial || <User className="w-4 h-4" />}
    </span>
  );
}
