import React from 'react';
import ReactQuill from 'react-quill-new';
import 'react-quill-new/dist/quill.snow.css';

/**
 * Reusable rich-text editor wrapping react-quill-new with a compact,
 * dialog-friendly toolbar. The value/onChange contract is HTML string.
 */
export default function RichTextEditor({ value, onChange, placeholder, readOnly, minHeight = 120, className }) {
  return (
    <div className={`rounded-md border border-input overflow-hidden bg-background ${className || ''}`}>
      <ReactQuill
        theme="snow"
        value={value || ''}
        onChange={onChange}
        readOnly={readOnly}
        placeholder={placeholder}
        modules={{
          toolbar: [
            ['bold', 'italic', 'underline', 'strike'],
            [{ list: 'ordered' }, { list: 'bullet' }],
            ['link'],
            ['clean'],
          ],
        }}
        style={{ minHeight }}
      />
    </div>
  );
}