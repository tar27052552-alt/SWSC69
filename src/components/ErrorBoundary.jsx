import React from 'react';
import { RotateCw, AlertTriangle } from 'lucide-react';

export class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error };
  }

  componentDidCatch(error, errorInfo) {
    console.error("Uncaught React Error:", error, errorInfo);
  }

  handleReload = () => {
    window.location.reload();
  };

  render() {
    if (this.state.hasError) {
      return (
        <div style={{
          minHeight: '100vh',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          background: 'linear-gradient(135deg, #f5f3ff 0%, #fafafa 50%, #fffbeb 100%)',
          padding: 24,
          fontFamily: "'Noto Sans Thai', sans-serif"
        }}>
          <div style={{
            background: '#ffffff',
            borderRadius: 20,
            padding: '32px 28px',
            maxWidth: 420,
            width: '100%',
            textAlign: 'center',
            boxShadow: '0 12px 36px rgba(74, 18, 112, 0.1)',
            border: '1px solid #e9dff2',
            borderTop: '4px solid #fbbf24'
          }}>
            <div style={{
              width: 56, height: 56,
              borderRadius: '50%',
              background: '#fef2f2',
              color: '#ef4444',
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              marginBottom: 16
            }}>
              <AlertTriangle size={28} />
            </div>
            <h2 style={{ fontSize: 20, fontWeight: 800, color: '#1e0a2e', margin: '0 0 8px 0' }}>
              เกิดข้อผิดพลาดในการโหลดหน้าเว็บ
            </h2>
            <p style={{ fontSize: 14, color: '#5b4d6e', lineHeight: 1.5, margin: '0 0 24px 0' }}>
              ขออภัยในความไม่สะดวก ระบบพบข้อผิดพลาดชั่วคราวขณะโหลดข้อมูลหรือสลับหน้า
            </p>
            <button
              type="button"
              className="btn btn-primary"
              onClick={this.handleReload}
              style={{
                width: '100%',
                padding: '12px 20px',
                borderRadius: 12,
                fontSize: 14.5,
                fontWeight: 700,
                background: 'linear-gradient(135deg, #4a1270 0%, #6b21a8 100%)',
                boxShadow: '0 6px 18px rgba(74, 18, 112, 0.25)'
              }}
            >
              <RotateCw size={16} />
              โหลดระบบใหม่อีกครั้ง
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
