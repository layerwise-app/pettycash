import { useRef, type ReactNode } from 'react';
import { useDesk } from './context';
import { cx } from './ui';

/** Files picked on 1 page and opened on the next. */
let hand: File[] = [];
export const takeFiles = () => {
  const files = hand;
  hand = [];
  return files;
};
export const giveFiles = (files: File[]) => (hand = files);

const kinds = 'image/jpeg,image/png,image/webp,image/heic,image/heif,application/pdf,.heic,.heif';

/** Opens the camera on a phone, or the files, and goes on to the 4 facts. */
export function PickButton({
  camera,
  children,
  className,
  onFiles
}: {
  camera?: boolean;
  children: ReactNode;
  className?: string;
  onFiles?: (files: File[]) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const { go } = useDesk();
  return (
    <>
      <button type='button' className={cx('btn', className)} onClick={() => input.current?.click()}>
        {children}
      </button>
      <input
        ref={input}
        type='file'
        accept={camera ? 'image/*' : kinds}
        capture={camera ? 'environment' : undefined}
        multiple={!camera}
        hidden
        data-pick={camera ? 'camera' : 'files'}
        onChange={(e) => {
          const files = [...(e.target.files ?? [])];
          e.target.value = '';
          if (!files.length) return;
          if (onFiles) return onFiles(files);
          giveFiles(files);
          go('new', { search: { kind: 'photo' } });
        }}
      />
    </>
  );
}
