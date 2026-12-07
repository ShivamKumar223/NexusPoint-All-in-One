import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { useMenu } from '../../context/MenuContext';
import { useAuth } from '../../context/AuthContext';
import { toast } from 'react-toastify';
import API from '../../api/axios';
import Modal from '../../components/common/Modal';
import {
  IoAdd, IoTrashOutline, IoCreate, IoEyeOutline,
  IoSearchOutline, IoFunnelOutline, IoPeopleOutline,
  IoPersonOutline, IoBriefcaseOutline, IoCodeSlashOutline
} from 'react-icons/io5';
import '../shared/Shared.css';

const ROLE_LABELS = {
  admin: 'Admin',
  'project-manager': 'Project Manager',
  'team-owner': 'Team Owner',
  developer: 'Developer',
};

const ROLE_FILTER_OPTIONS = [
  { label: 'All Roles', value: 'all' },
  { label: 'Admin', value: 'admin' },
  { label: 'Project Manager', value: 'project-manager' },
  { label: 'Team Owner', value: 'team-owner' },
  { label: 'Developer', value: 'developer' },
];

const roleColor = (r) => {
  const map = { admin: 'danger', 'project-manager': 'purple', 'team-owner': 'info', developer: 'success' };
  return map[r] || 'secondary';
};

const MemberList = () => {
  const navigate = useNavigate();
  const { setActiveMenu } = useMenu();
  const { getRole } = useAuth();
  const role = getRole();
  const [members, setMembers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('all');
  const [editModal, setEditModal] = useState({ open: false, member: null });
  const [editForm, setEditForm] = useState({ name: '', designation: '', skills: '' });
  const [deleteId, setDeleteId] = useState(null);

  // Map role to correct API path prefix
  const getApiPrefix = () => {
    if (role === 'master-Admin') return 'master-admin';
    return role;
  };

  // Get the correct members endpoint per role
  const getMembersEndpoint = () => {
    const prefix = getApiPrefix();
    if (role === 'project-manager') return `/${prefix}/org-members`;
    return `/${prefix}/members`;
  };

  // Only master-Admin and admin have member CRUD
  const canEditDelete = role === 'master-Admin' || role === 'admin';
  const canCreate = role === 'master-Admin' || role === 'admin';

  useEffect(() => { setActiveMenu('members'); fetchMembers(); }, []);

  const fetchMembers = async () => {
    try {
      const res = await API.get(getMembersEndpoint());
      setMembers(res.data.data || res.data.members || []);
    } catch (err) { console.error(err); }
    finally { setLoading(false); }
  };

  const handleDelete = async () => {
    if (!canEditDelete || !deleteId) return;
    try {
      await API.delete(`/${getApiPrefix()}/member/${deleteId}`);
      toast.success('Member deleted');
      setDeleteId(null);
      fetchMembers();
    } catch (err) { toast.error(err.response?.data?.message || 'Delete failed'); }
  };

  const openEdit = (member) => {
    if (!canEditDelete) return;
    setEditForm({ name: member.name, designation: member.designation, skills: member.skills?.join(', ') || '' });
    setEditModal({ open: true, member });
  };

  const handleUpdate = async (e) => {
    e.preventDefault();
    try {
      await API.patch(`/${getApiPrefix()}/member/${editModal.member._id}`, {
        name: editForm.name, designation: editForm.designation,
        skills: editForm.skills.split(',').map(s => s.trim()).filter(Boolean),
      });
      toast.success('Member updated');
      setEditModal({ open: false, member: null });
      fetchMembers();
    } catch (err) { toast.error(err.response?.data?.message || 'Update failed'); }
  };

  const filtered = members.filter(m => {
    const matchSearch = m.name?.toLowerCase().includes(search.toLowerCase()) ||
      m.memberId?.toLowerCase().includes(search.toLowerCase()) ||
      m.designation?.toLowerCase().includes(search.toLowerCase());
    const mRole = Array.isArray(m.role) ? m.role[0] : m.role;
    const matchRole = roleFilter === 'all' || mRole === roleFilter;
    return matchSearch && matchRole;
  });

  if (loading) return <div className="page-loading">Loading members...</div>;

  return (
    <div className="page-container">
      <div className="page-header">
        <div className="page-header-left">
          <h1 className="page-title">Members</h1>
          <p className="page-subtitle">{members.length} member{members.length !== 1 ? 's' : ''}</p>
        </div>
        {canCreate && (
          <button className="btn btn-primary" onClick={() => navigate('/members/create')}>
            <IoAdd size={18} /> Add Member
          </button>
        )}
      </div>

      {/* Search & Filter */}
      <div className="filter-bar">
        <div className="search-box">
          <IoSearchOutline size={16} className="search-icon" />
          <input className="search-input" placeholder="Search members..." value={search} onChange={e => setSearch(e.target.value)} />
        </div>
        <div className="filter-group">
          <IoFunnelOutline size={16} />
          <select className="form-select filter-select" value={roleFilter} onChange={e => setRoleFilter(e.target.value)}>
            {ROLE_FILTER_OPTIONS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="empty-state">
          <IoPeopleOutline size={48} />
          <h3>No members found</h3>
          <p>{search || roleFilter !== 'all' ? 'Try adjusting your filters.' : 'Create your first member to get started.'}</p>
          {canCreate && <button className="btn btn-primary" onClick={() => navigate('/members/create')}><IoAdd size={16} /> Add Member</button>}
        </div>
      ) : (
        <div className="card-grid">
          {filtered.map(m => {
            const mRole = Array.isArray(m.role) ? m.role[0] : m.role;
            return (
              <div
                key={m._id}
                className="item-card"
                onClick={() => navigate(`/members/${m._id}`)}
                style={{ cursor: 'pointer' }}
              >
                <div className="item-card-header">
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                    <div style={{
                      width: 40, height: 40, borderRadius: '50%',
                      background: 'var(--accent)', color: '#fff',
                      display: 'flex', alignItems: 'center', justifyContent: 'center',
                      fontWeight: 600, fontSize: '1rem', flexShrink: 0
                    }}>
                      {m.name?.charAt(0).toUpperCase()}
                    </div>
                    <div>
                      <h3 className="item-card-title">{m.name}</h3>
                      <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>{m.memberId}</span>
                    </div>
                  </div>
                  <span className={`badge badge-${roleColor(mRole)}`}>{ROLE_LABELS[mRole] || mRole}</span>
                </div>

                <div className="item-card-meta" style={{ marginTop: '0.6rem' }}>
                  <span><IoBriefcaseOutline size={13} /> {m.designation}</span>
                </div>

                {m.skills && m.skills.length > 0 && (
                  <div className="member-chips" style={{ marginTop: '0.5rem' }}>
                    {m.skills.slice(0, 4).map((s, i) => (
                      <span key={i} className="item-card-tag">{s}</span>
                    ))}
                    {m.skills.length > 4 && (
                      <span className="item-card-tag">+{m.skills.length - 4}</span>
                    )}
                  </div>
                )}

                <div className="item-card-actions" onClick={e => e.stopPropagation()}>
                  {/* <button className="btn btn-secondary btn-sm" onClick={() => navigate(`/members/${m._id}`)}>
                    <IoEyeOutline size={14} /> View
                  </button> */}
                  {canEditDelete && (
                    <>
                      <button className="btn btn-secondary btn-sm" onClick={() => openEdit(m)}>
                        <IoCreate size={14} /> Edit
                      </button>
                      <button className="btn btn-danger btn-sm" onClick={() => setDeleteId(m._id)}>
                        <IoTrashOutline size={14} /> Delete
                      </button>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Delete Confirmation Modal */}
      <Modal isOpen={!!deleteId} onClose={() => setDeleteId(null)} title="Delete Member">
        <p>Are you sure you want to delete this member? This action cannot be undone.</p>
        <div className="modal-actions">
          <button className="btn btn-secondary" onClick={() => setDeleteId(null)}>Cancel</button>
          <button className="btn btn-danger" onClick={handleDelete}>Delete</button>
        </div>
      </Modal>

      {/* Edit Modal */}
      <Modal isOpen={editModal.open} onClose={() => setEditModal({ open: false, member: null })} title="Edit Member">
        <form onSubmit={handleUpdate}>
          <div className="form-group"><label>Name</label><input className="form-input" value={editForm.name} onChange={e => setEditForm({ ...editForm, name: e.target.value })} required /></div>
          <div className="form-group"><label>Designation</label><input className="form-input" value={editForm.designation} onChange={e => setEditForm({ ...editForm, designation: e.target.value })} required /></div>
          <div className="form-group"><label>Skills (comma separated)</label><input className="form-input" value={editForm.skills} onChange={e => setEditForm({ ...editForm, skills: e.target.value })} /></div>
          <div className="form-actions"><button type="button" className="btn btn-outline" onClick={() => setEditModal({ open: false, member: null })}>Cancel</button><button type="submit" className="btn btn-primary">Update</button></div>
        </form>
      </Modal>
    </div>
  );
};

export default MemberList;
