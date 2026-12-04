'use client'

import React, { useState } from 'react'
import { ChevronDown, MessageSquare, Paperclip, CheckCircle2, Clock, AlertCircle, Loader2, X, Send, Plus, Trash2 } from 'lucide-react'

export interface TaskCardProps {
  id: string
  taskName: string
  description: string
  status: 'pending' | 'in_progress' | 'awaiting_information' | 'approved'
  priority?: 'high' | 'normal' | 'low'
  dueDate?: string
  etaOverdue?: boolean
  assignee?: string
  assignedBy?: string
  completedAt?: string | null
  completedByName?: string | null
  comments?: Array<{ id: string; author: string; text: string; date: string }>
  documents?: Array<{ id: string; name: string; url: string; type: string }>
  onStatusChange?: (newStatus: string) => Promise<void>
  onAddComment?: (text: string) => Promise<void>
  onAddDocument?: (file: File) => Promise<void>
  onDeleteDocument?: (docId: string) => Promise<void>
}

const STATUS_CONFIG = {
  pending: { label: 'Pending', icon: Clock, color: 'bg-yellow-50 border-yellow-200', textColor: 'text-yellow-700', bgColor: 'bg-yellow-100' },
  // in_progress: { label: 'In Progress', icon: Loader2, color: 'bg-blue-50 border-blue-200', textColor: 'text-blue-700', bgColor: 'bg-blue-100' },
  // awaiting_information: { label: 'Awaiting Information', icon: AlertCircle, color: 'bg-orange-50 border-orange-200', textColor: 'text-orange-700', bgColor: 'bg-orange-100' },
  approved: { label: 'Approved', icon: CheckCircle2, color: 'bg-emerald-50 border-emerald-200', textColor: 'text-emerald-700', bgColor: 'bg-emerald-100' },
}

const PRIORITY_COLORS = {
  high: 'bg-red-100 text-red-700',
  normal: 'bg-gray-100 text-gray-700',
  low: 'bg-blue-100 text-blue-700',
}

export function TaskCard({
  id,
  taskName,
  description,
  status,
  priority = 'normal',
  dueDate,
  etaOverdue = false,
  assignee,
  assignedBy,
  completedAt,
  completedByName,
  comments = [],
  documents = [],
  onStatusChange,
  onAddComment,
  onAddDocument,
  onDeleteDocument,
}: TaskCardProps) {
  const [expanded, setExpanded] = useState(false)
  const [newComment, setNewComment] = useState('')
  const [commentLoading, setCommentLoading] = useState(false)
  const [docLoading, setDocLoading] = useState(false)
  const [changing, setChanging] = useState(false)
  const [deletingDocId, setDeletingDocId] = useState<string | null>(null)

  const config = STATUS_CONFIG[status] ?? STATUS_CONFIG.pending
  const Icon = config.icon

  async function handleStatusChange(newStatus: string) {
    if (!onStatusChange) return
    setChanging(true)
    try {
      await onStatusChange(newStatus)
    } finally {
      setChanging(false)
    }
  }

  async function handleAddComment() {
    if (!newComment.trim() || !onAddComment) return
    setCommentLoading(true)
    try {
      await onAddComment(newComment)
      setNewComment('')
    } finally {
      setCommentLoading(false)
    }
  }

  async function handleAddDocument(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file || !onAddDocument) return
    setDocLoading(true)
    try {
      await onAddDocument(file)
    } finally {
      setDocLoading(false)
      // reset file input
      e.target.value = ''
    }
  }

  async function handleDeleteDocument(docId: string) {
    if (!onDeleteDocument) return
    setDeletingDocId(docId)
    try {
      await onDeleteDocument(docId)
    } finally {
      setDeletingDocId(null)
    }
  }

  return (
    <div className={`border-l-4 rounded-lg overflow-hidden transition-all ${config.color} ${expanded ? 'ring-2 ring-blue-300' : ''}`}>
      {/* Card Header - Click to expand */}
      <button
        onClick={() => setExpanded(!expanded)}
        className="w-full p-4 flex items-start justify-between hover:bg-black/2 transition-colors text-left"
      >
        <div className="flex-1">
          <div className="flex items-center gap-3 mb-2">
            <Icon className={`w-5 h-5 ${config.textColor} ${status === 'in_progress' ? 'animate-spin' : ''}`} />
            <h4 className="font-semibold text-slate-900">{taskName}</h4>
            {priority === 'high' && (
              <span className={`text-xs font-bold px-2 py-0.5 rounded-full bg-red-100 text-red-700`}>HIGH</span>
            )}
            {etaOverdue && (
              <span className="text-xs font-bold px-2 py-0.5 rounded-full bg-red-600 text-white">OVERDUE</span>
            )}
          </div>
          <p className="text-sm text-slate-600 ml-8">{description}</p>
          {(dueDate || assignedBy) && (
            <p className={`text-xs ml-8 mt-1 ${etaOverdue ? 'text-red-600 font-semibold' : 'text-slate-500'}`}>
              {dueDate && <span>{etaOverdue ? 'Was due' : 'Due'}: {dueDate}</span>}
              {dueDate && assignedBy && <span className="mx-1.5">&bull;</span>}
              {assignedBy && <span>Assigned by: {assignedBy}</span>} 
              <span className="mx-1.5">&bull;</span>
              {assignee && <span>Assigned to: {assignee}</span>}
            </p>
          )}
          {status === 'approved' && (completedByName || completedAt) && (
            <p className="text-xs text-emerald-700 ml-8 mt-1 flex items-center gap-1">
              <CheckCircle2 className="w-3 h-3" />
              {completedByName && <span>Completed by {completedByName}</span>}
              {completedByName && completedAt && <span className="mx-1">&bull;</span>}
              {completedAt && (
                <span>
                  {new Date(completedAt).toLocaleString('en-IN', {
                    day: '2-digit', month: 'short', year: 'numeric',
                    hour: '2-digit', minute: '2-digit', hour12: true,
                  })}
                </span>
              )}
            </p>
          )}
        </div>
        <ChevronDown className={`w-5 h-5 text-slate-400 transition-transform ${expanded ? 'rotate-180' : ''}`} />
      </button>

      {/* Expanded Content */}
      {expanded && (
        <div className="border-t border-current/10 bg-white">
          {/* Status Selector */}
          <div className="px-4 py-3 border-b border-slate-200 bg-slate-50">
            <p className="text-xs font-semibold text-slate-700 mb-2">Status:</p>
            <div className="flex flex-wrap gap-2">
              {Object.entries(STATUS_CONFIG).map(([statusKey, statusConfig]) => (
                <button
                  key={statusKey}
                  onClick={() => handleStatusChange(statusKey)}
                  disabled={changing}
                  className={`px-3 py-1 rounded-full text-xs font-semibold transition-all ${
                    status === statusKey
                      ? `${statusConfig.bgColor} ${statusConfig.textColor} ring-2 ring-offset-1 ring-current`
                      : 'bg-slate-200 text-slate-700 hover:bg-slate-300'
                  } disabled:opacity-50`}
                >
                  {changing && status === statusKey ? <Loader2 className="w-3 h-3 animate-spin inline mr-1" /> : null}
                  {statusConfig.label}
                </button>
              ))}
            </div>
          </div>

          {/* Comments Section */}
          <div className="px-4 py-4 border-b border-slate-200">
            <div className="flex items-center gap-2 mb-3">
              <MessageSquare className="w-4 h-4 text-slate-600" />
              <h5 className="font-semibold text-slate-900">Comments ({comments.length})</h5>
            </div>

            {/* Existing Comments */}
            <div className="space-y-2 mb-3 max-h-40 overflow-y-auto">
              {comments.map(comment => (
                <div key={comment.id} className="bg-slate-50 rounded p-2 text-sm">
                  <div className="flex justify-between items-start">
                    <p className="font-semibold text-slate-700">{comment.author}</p>
                    <span className="text-xs text-slate-500">{comment.date}</span>
                  </div>
                  <p className="text-slate-600 mt-1">{comment.text}</p>
                </div>
              ))}
            </div>

            {/* Add Comment */}
            <div className="flex gap-2">
              <input
                type="text"
                value={newComment}
                onChange={(e) => setNewComment(e.target.value)}
                placeholder="Add a comment..."
                className="flex-1 px-3 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              <button
                onClick={handleAddComment}
                disabled={commentLoading || !newComment.trim()}
                className="px-3 py-2 bg-blue-600 text-white rounded-lg hover:bg-blue-700 disabled:opacity-50 text-sm font-semibold flex items-center gap-2"
              >
                {commentLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {/* Documents Section */}
          <div className="px-4 py-4">
            <div className="flex items-center gap-2 mb-3">
              <Paperclip className="w-4 h-4 text-slate-600" />
              <h5 className="font-semibold text-slate-900">Documents ({documents.length})</h5>
            </div>

            {/* Document List */}
            <div className="space-y-1 mb-3">
              {documents.map(doc => (
                <div key={doc.id} className="flex items-center gap-2 p-2 bg-slate-50 rounded hover:bg-slate-100 group">
                  <Paperclip className="w-3 h-3 text-slate-400 flex-shrink-0" />
                  <a
                    href={doc.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex-1 text-sm text-blue-600 hover:underline truncate"
                  >
                    {doc.name}
                    <span className="text-xs text-slate-500 ml-1">({doc.type})</span>
                  </a>
                  {onDeleteDocument && (
                    <button
                      onClick={() => handleDeleteDocument(doc.id)}
                      disabled={deletingDocId === doc.id}
                      className="p-1 text-slate-400 hover:text-red-600 rounded transition-colors opacity-0 group-hover:opacity-100 disabled:opacity-50"
                      title="Delete document"
                    >
                      {deletingDocId === doc.id
                        ? <Loader2 className="w-3 h-3 animate-spin" />
                        : <Trash2 className="w-3 h-3" />
                      }
                    </button>
                  )}
                </div>
              ))}
            </div>

            {/* Upload Document */}
            <label className="flex items-center gap-2 px-3 py-2 border-2 border-dashed border-slate-300 rounded-lg cursor-pointer hover:border-blue-400 hover:bg-blue-50 transition-colors">
              <Plus className="w-4 h-4 text-slate-600" />
              <span className="text-sm font-semibold text-slate-700">Upload Document</span>
              <input
                type="file"
                onChange={handleAddDocument}
                disabled={docLoading}
                className="hidden"
              />
            </label>
          </div>
        </div>
      )}
    </div>
  )
}
