'use client'

import { useState, useCallback } from 'react'
import { QMSRecord, QMSRecordType } from '@/lib/types'
import { MOCK_QMS_RECORDS } from '@/lib/constants/mockData'

export function useQuality() {
  const [qmsRecords, setQmsRecords] = useState<QMSRecord[]>(MOCK_QMS_RECORDS)

  const updateRecordStatus = useCallback((recordId: string, status: QMSRecord['status']) => {
    setQmsRecords(prev => prev.map(record =>
      record.id === recordId ? { ...record, status } : record
    ))
  }, [])

  const getRecordsByType = useCallback((type: QMSRecordType) => {
    return qmsRecords.filter(record => record.type === type)
  }, [qmsRecords])

  const getRecordsByStatus = useCallback((status: QMSRecord['status']) => {
    return qmsRecords.filter(record => record.status === status)
  }, [qmsRecords])

  const getRecordsBySeverity = useCallback((severity: QMSRecord['severity']) => {
    return qmsRecords.filter(record => record.severity === severity)
  }, [qmsRecords])

  const getOpenRecords = useCallback(() => {
    return qmsRecords.filter(record => record.status === 'open' || record.status === 'in_progress')
  }, [qmsRecords])

  const getQualityMetrics = useCallback((department?: string) => {
    const filtered = department 
      ? qmsRecords.filter(record => record.department === department)
      : qmsRecords
    
    return {
      total: filtered.length,
      open: filtered.filter(r => r.status === 'open').length,
      inProgress: filtered.filter(r => r.status === 'in_progress').length,
      resolved: filtered.filter(r => r.status === 'resolved').length,
      closed: filtered.filter(r => r.status === 'closed').length,
      critical: filtered.filter(r => r.severity === 'critical').length,
      high: filtered.filter(r => r.severity === 'high').length,
      NCRCount: filtered.filter(r => r.type === 'ncr').length,
      CAPACount: filtered.filter(r => r.type === 'capa').length,
      calibrationOverdue: filtered.filter(r => r.type === 'calibration' && new Date() > r.dueDate).length
    }
  }, [qmsRecords])

  const addQmsRecord = useCallback((record: QMSRecord) => {
    setQmsRecords(prev => [...prev, record])
  }, [])

  return {
    qmsRecords,
    setQmsRecords,
    updateRecordStatus,
    getRecordsByType,
    getRecordsByStatus,
    getRecordsBySeverity,
    getOpenRecords,
    getQualityMetrics,
    addQmsRecord
  }
}
