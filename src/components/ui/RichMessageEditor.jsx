import React from 'react';
import ReactQuill from 'react-quill-new';
import 'react-quill-new/dist/quill.snow.css';

// Compact rich-text editor for email message fields. Produces HTML so the
// backend can render it inline in the email body. Kept intentionally small
// (bold/italic/underline, lists, indent, link) so it fits inside dense dialogs.
export default function RichMessageEditor({ value, onChange, placeholder, minHeight = 90 }) {
  return (
    <ReactQuill
      theme="snow"
      placeholder={placeholder || 'Add a message to include in the email...'}
      value={value || ''}
      onChange={onChange}
      className="bg-background rich-message-editor"
      modules={{
        toolbar: [
          ['bold', 'italic', 'underline'],
          [{ list: 'ordered' }, { list: 'bullet' }],
          [{ indent: '-1' }, { indent: '+1' }],
          ['link'],
          ['clean'],
        ],
      }}
      formats={['bold', 'italic', 'underline', 'list', 'bullet', 'indent', 'link']}
    />
  );
}