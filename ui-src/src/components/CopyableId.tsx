import React, { useEffect, useRef, useState } from 'react';
import { Tooltip, message } from 'antd';
import { CheckOutlined, CopyOutlined } from '@ant-design/icons';
import { copyText } from '../bridge/dbx';
import { useWorkbench } from '../context/WorkbenchContext';

interface CopyableIdProps {
  id: number | string;
  prefix?: string;
  asTag?: boolean;
}

export const CopyableId: React.FC<CopyableIdProps> = ({ id, prefix = '', asTag = false }) => {
  const { locale } = useWorkbench();
  const [copied, setCopied] = useState(false);
  const timerRef = useRef<number | null>(null);
  const raw = String(id);
  const isEn = locale === 'en';

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    };
  }, []);

  const handleCopy = async (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    const ok = await copyText(raw);
    if (ok) {
      setCopied(true);
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
      timerRef.current = window.setTimeout(() => setCopied(false), 1400);
      message.success(isEn ? `Copied ID: ${raw}` : `已复制 ID：${raw}`);
    } else {
      message.warning(isEn ? 'Copy failed' : '复制失败，请手动复制');
    }
  };

  return (
    <Tooltip title={copied ? (isEn ? 'Copied' : '已复制') : (isEn ? 'Click to copy ID' : '点击复制 ID')}>
      <button
        type="button"
        onClick={(e) => void handleCopy(e)}
        aria-label={isEn ? `Copy ID ${raw}` : `复制 ID ${raw}`}
        className={`xj-copy-id tabular-nums mono-text${asTag ? ' xj-copy-id--tag' : ''}${copied ? ' xj-copy-id--copied' : ''}`}
      >
        <span>{`${prefix}${raw}`}</span>
        {copied ? (
          <CheckOutlined className="xj-copy-id-icon" style={{ color: '#16a34a' }} />
        ) : (
          <CopyOutlined className="xj-copy-id-icon" />
        )}
      </button>
    </Tooltip>
  );
};
