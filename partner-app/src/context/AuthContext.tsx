import React, { createContext, useContext, useEffect, useState } from 'react';
import AsyncStorage from '@react-native-async-storage/async-storage';
import axios from 'axios';
import { API_BASE_URL } from '../constants/config';
import { setAuthToken, setRefreshToken, clearAuthToken, setOnAuthError } from '../services/apiClient';
import socketService from '../services/socketService';

interface Driver {
  _id: string;
  name: string;
  email: string;
  phone?: string;
  role: string;
  profileImage?: string;
  isDriver: boolean;
  isVerified: boolean;
  isOnline: boolean;
  rating?: number;
  totalRides?: number;
  earnings?: number;
  licenseNumber?: string;
  onboardingStatus?: string;
  rejectionReason?: string;
  documents?: Record<string, string>;
  vehicle?: any;
  currentLocation?: any;
  token?: string;
}

interface AuthContextType {
  driver: Driver | null;
  token: string | null;
  isLoading: boolean;
  termsAccepted: boolean;
  acceptTerms: () => Promise<void>;
  login: (email: string, password: string) => Promise<void>;
  registerAndOnboard: (name: string, email: string, password: string, phone: string) => Promise<void>;
  logout: () => Promise<void>;
  updateDriver: (data: Partial<Driver>) => void;
  refreshProfile: () => Promise<Driver | null>;
  otpLogin: {
    requestOtp: (phone: string) => Promise<any>;
    verifyOtp: (phone: string, otp: string) => Promise<{ isNewUser: boolean }>;
    registerNew: (phone: string, name: string) => Promise<void>;
  };
}

const DriverAuthContext = createContext<AuthContextType | undefined>(undefined);

export const useDriverAuth = () => {
  const context = useContext(DriverAuthContext);
  if (!context) throw new Error('useDriverAuth must be used within DriverAuthProvider');
  return context;
};

export const DriverAuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [driver, setDriver] = useState<Driver | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [termsAccepted, setTermsAccepted] = useState(false);

  useEffect(() => {
    bootstrapAsync();
    setOnAuthError(() => {
      AsyncStorage.multiRemove(['driver_token', 'driver_refresh_token', 'driver_data', 'driver_terms_accepted']);
      clearAuthToken();
      delete axios.defaults.headers.common['Authorization'];
      setToken(null);
      setDriver(null);
    });
    return () => setOnAuthError(null);
  }, []);

  const bootstrapAsync = async () => {
    let timeoutId: ReturnType<typeof setTimeout> | undefined;
    try {
      const storedEntries = await Promise.race([
        AsyncStorage.multiGet([
          'driver_token',
          'driver_refresh_token',
          'driver_data',
          'driver_terms_accepted',
        ]),
        new Promise<null>((resolve) => {
          timeoutId = setTimeout(() => resolve(null), 5000);
        }),
      ]);

      if (!storedEntries) return;

      const storedValues = Object.fromEntries(storedEntries);
      const storedToken = storedValues.driver_token;
      const storedRefreshToken = storedValues.driver_refresh_token;
      const storedDriver = storedValues.driver_data;
      const storedTerms = storedValues.driver_terms_accepted;
      if (storedTerms === '1') setTermsAccepted(true);
      if (storedToken && storedDriver) {
        setToken(storedToken);
        setDriver(JSON.parse(storedDriver));
        setAuthToken(storedToken);
        if (storedRefreshToken) setRefreshToken(storedRefreshToken);
        axios.defaults.headers.common['Authorization'] = `Bearer ${storedToken}`;
      }
    } catch (err) {
      // silently fail
    } finally {
      if (timeoutId) clearTimeout(timeoutId);
      setIsLoading(false);
    }
  };

  const acceptTerms = async () => {
    await AsyncStorage.setItem('driver_terms_accepted', '1');
    setTermsAccepted(true);
  };

  const storeAuth = async (accessToken: string, refreshTokenVal: string | undefined, driverData: Driver) => {
    const withToken = { ...driverData, token: accessToken };
    await AsyncStorage.setItem('driver_token', accessToken);
    if (refreshTokenVal) await AsyncStorage.setItem('driver_refresh_token', refreshTokenVal);
    await AsyncStorage.setItem('driver_data', JSON.stringify(withToken));
    setAuthToken(accessToken);
    if (refreshTokenVal) setRefreshToken(refreshTokenVal);
    axios.defaults.headers.common['Authorization'] = `Bearer ${accessToken}`;
    setToken(accessToken);
    setDriver(withToken);
  };

  const login = async (email: string, password: string) => {
    const response = await axios.post(`${API_BASE_URL}/auth/login`, { email, password });
    const { token: accessToken, refreshToken: refreshTokenVal, user: driverData } = response.data;
    await storeAuth(accessToken, refreshTokenVal, driverData);
  };

  const registerAndOnboard = async (name: string, email: string, password: string, phone: string) => {
    const response = await axios.post(`${API_BASE_URL}/auth/register`, {
      name,
      email,
      password,
      phone,
      role: 'driver',
    });
    const { token: accessToken, refreshToken: refreshTokenVal, user: driverData } = response.data;
    await storeAuth(accessToken, refreshTokenVal, driverData);
  };

  const logout = async () => {
    socketService.disconnect();
    await AsyncStorage.multiRemove(['driver_token', 'driver_refresh_token', 'driver_data', 'driver_terms_accepted']);
    clearAuthToken();
    delete axios.defaults.headers.common['Authorization'];
    setToken(null);
    setDriver(null);
  };

  const updateDriver = (data: Partial<Driver>) => {
    if (driver) {
      const updated = { ...driver, ...data };
      setDriver(updated);
      AsyncStorage.setItem('driver_data', JSON.stringify(updated));
    }
  };

  const refreshProfile = async () => {
    if (!token) return null;
    try {
      const response = await axios.get(`${API_BASE_URL}/auth/me`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const profile = { ...response.data.user, token };
      setDriver(profile);
      AsyncStorage.setItem('driver_data', JSON.stringify(profile));
      return profile;
    } catch (err) {
      return null;
    }
  };

  const otpLogin = {
    requestOtp: async (phone: string) => {
      const res = await axios.post(`${API_BASE_URL}/auth/twilio/otp/request`, {
        phone,
        role: 'driver',
        channel: 'sms',
      }, { timeout: 15000 });
      return res.data;
    },
    verifyOtp: async (phone: string, otp: string) => {
      const res = await axios.post(`${API_BASE_URL}/auth/twilio/otp/verify`, {
        phone,
        otp,
        role: 'driver',
      }, { timeout: 15000 });
      const data = res.data;

      if (data.token && data.user) {
        await storeAuth(data.token, data.refreshToken, data.user);
      }

      return { isNewUser: data.isNewUser, requestId: data.requestId, ...data };
    },
    registerNew: async (phone: string, name: string) => {
      const res = await axios.post(`${API_BASE_URL}/auth/twilio/otp/register`, {
        phone,
        name,
        role: 'driver',
      }, { timeout: 15000 });
      const data = res.data;

      if (data.token && data.user) {
        await storeAuth(data.token, data.refreshToken, data.user);
      }
    },
  };

  return (
    <DriverAuthContext.Provider value={{ driver, token, isLoading, termsAccepted, acceptTerms, login, registerAndOnboard, logout, updateDriver, refreshProfile, otpLogin }}>
      {children}
    </DriverAuthContext.Provider>
  );
};
