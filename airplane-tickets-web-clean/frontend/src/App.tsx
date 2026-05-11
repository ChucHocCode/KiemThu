import { useEffect, useState } from 'react'
import './App.css'
import { AuthProvider, useAuth } from './context/AuthContext'
import { LanguageProvider } from './context/LanguageContext'
import { LoginPage } from './pages/LoginPage'
import { RegisterPage } from './pages/RegisterPage'
import { HomePage } from './pages/HomePage'
import { SearchPage } from './pages/SearchPage'
import { BookingPage } from './pages/BookingPage'
import { StatusPage } from './pages/StatusPage'
import { PaymentPage } from './pages/PaymentPage'
import { RefundExchangePage } from './pages/RefundExchangePage'
import { Header } from './components/Header'

import { ContactPage } from './pages/ContactPage'

type Page = 'login' | 'register' | 'home' | 'search' | 'booking' | 'status' | 'refund-exchange' | 'payment' | 'contact'



function AppContent() {
  const { isAuthenticated } = useAuth()
  const [currentPage, setCurrentPage] = useState<Page>(isAuthenticated ? 'home' : 'login')
  const [authPage, setAuthPage] = useState<'login' | 'register'>('login')
  const [searchParams, setSearchParams] = useState<any>(null)

  useEffect(() => {
    if (isAuthenticated && (currentPage === 'login' || currentPage === 'register')) {
      setCurrentPage('home')
    }
  }, [isAuthenticated, currentPage])

  if (!isAuthenticated) {
    return (
      <LanguageProvider>
        <div className="app">
          {authPage === 'login' ? (
            <LoginPage onSwitchToRegister={() => setAuthPage('register')} />
          ) : (
            <RegisterPage onSwitchToLogin={() => setAuthPage('login')} />
          )}
        </div>
      </LanguageProvider>
    )
  }

  return (
    <LanguageProvider>
      <div className="app">
        <Header 
          currentPage={currentPage} 
          onNavigate={(page) => setCurrentPage(page as Page)}
        />

        <main className="main-content">
          {currentPage === 'home' && (
            <HomePage 
              onSearchFlight={setSearchParams}
              onNavigate={(page) => setCurrentPage(page as Page)}
            />
          )}

          {currentPage === 'search' && (
            <SearchPage 
              searchParams={searchParams}
              onSearchFlight={setSearchParams}
              onNavigate={(page) => setCurrentPage(page as Page)}
            />
          )}

          {currentPage === 'booking' && (
            <BookingPage 
              onNavigate={(page) => setCurrentPage(page as Page)}
            />
          )}

          {currentPage === 'status' && (
            <StatusPage 
              onNavigate={(page) => setCurrentPage(page as Page)}
            />
          )}

          {currentPage === 'payment' && (
            <PaymentPage 
              onNavigate={(page) => setCurrentPage(page as Page)}
            />
          )}

          {currentPage === 'refund-exchange' && (
            <RefundExchangePage 
              onNavigate={(page) => setCurrentPage(page as Page)}
            />
          )}

          {currentPage === 'contact' && (
            <ContactPage 
              onNavigate={(page) => setCurrentPage(page as Page)}
            />
          )}
        </main>

      </div>
    </LanguageProvider>
  )
}

export default function App() {
  return (
    <AuthProvider>
      <AppContent />
    </AuthProvider>
  )
}
