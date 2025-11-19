// server.js
const express = require('express');
const mysql = require('mysql2');
const bodyParser = require('body-parser');
const path = require('path');

const app = express();
const PORT = 3000;

// Middleware
app.use(bodyParser.urlencoded({ extended: true }));
app.use(bodyParser.json());
app.use(express.static('public'));

// MySQL Connection
const db = mysql.createConnection({
  host: 'localhost',
  user: 'root',
  password: 'admin', // Change this
  database: 'canteen_db'
});

db.connect((err) => {
  if (err) {
    console.error('Database connection failed:', err);
    return;
  }
  console.log('Connected to MySQL database');
});

// Create tables if they don't exist
const createTables = () => {
  const tables = [
    `CREATE TABLE IF NOT EXISTS users (
      id INT AUTO_INCREMENT PRIMARY KEY,
      name VARCHAR(100) NOT NULL,
      email VARCHAR(100) UNIQUE NOT NULL,
      phone VARCHAR(15),
      role ENUM('student', 'staff', 'admin') DEFAULT 'student',
      balance DECIMAL(10,2) DEFAULT 0.00,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )`,
    `CREATE TABLE IF NOT EXISTS menu_items (
      id INT AUTO_INCREMENT PRIMARY KEY,
      name VARCHAR(100) NOT NULL,
      category VARCHAR(50),
      price DECIMAL(10,2) NOT NULL,
      description TEXT,
      available BOOLEAN DEFAULT true,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )`,
    `CREATE TABLE IF NOT EXISTS orders (
      id INT AUTO_INCREMENT PRIMARY KEY,
      user_id INT,
      total_amount DECIMAL(10,2),
      status ENUM('pending', 'preparing', 'ready', 'completed', 'cancelled') DEFAULT 'pending',
      order_date TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(id)
    )`,
    `CREATE TABLE IF NOT EXISTS order_items (
      id INT AUTO_INCREMENT PRIMARY KEY,
      order_id INT,
      menu_item_id INT,
      quantity INT,
      price DECIMAL(10,2),
      FOREIGN KEY (order_id) REFERENCES orders(id),
      FOREIGN KEY (menu_item_id) REFERENCES menu_items(id)
    )`,
    `CREATE TABLE IF NOT EXISTS feedback (
      id INT AUTO_INCREMENT PRIMARY KEY,
      user_id INT,
      rating INT CHECK (rating >= 1 AND rating <= 5),
      comments TEXT,
      created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(id)
    )`
  ];

  tables.forEach(query => {
    db.query(query, (err) => {
      if (err) console.error('Error creating table:', err);
    });
  });
};

createTables();

// Routes

// 1. User Registration
app.post('/api/register', (req, res) => {
  const { name, email, phone, role } = req.body;
  const query = 'INSERT INTO users (name, email, phone, role) VALUES (?, ?, ?, ?)';
  
  db.query(query, [name, email, phone, role], (err, result) => {
    if (err) {
      return res.status(500).json({ error: err.message });
    }
    res.json({ message: 'User registered successfully', userId: result.insertId });
  });
});

// 2. Add Menu Item
app.post('/api/menu', (req, res) => {
  const { name, category, price, description } = req.body;
  const query = 'INSERT INTO menu_items (name, category, price, description) VALUES (?, ?, ?, ?)';
  
  db.query(query, [name, category, price, description], (err, result) => {
    if (err) {
      return res.status(500).json({ error: err.message });
    }
    res.json({ message: 'Menu item added successfully', itemId: result.insertId });
  });
});

// Get all menu items
app.get('/api/menu', (req, res) => {
  db.query('SELECT * FROM menu_items WHERE available = true', (err, results) => {
    if (err) {
      return res.status(500).json({ error: err.message });
    }
    res.json(results);
  });
});

// Get all users
app.get('/api/users', (req, res) => {
  db.query('SELECT id, name, email, role, balance FROM users', (err, results) => {
    if (err) {
      return res.status(500).json({ error: err.message });
    }
    res.json(results);
  });
});

// 3. Place Order
app.post('/api/orders', (req, res) => {
  const { userId, items } = req.body;
  
  // Calculate total
  let total = 0;
  const itemQueries = items.map(item => {
    return new Promise((resolve, reject) => {
      db.query('SELECT price FROM menu_items WHERE id = ?', [item.menuItemId], (err, results) => {
        if (err) reject(err);
        else {
          total += results[0].price * item.quantity;
          resolve({ ...item, price: results[0].price });
        }
      });
    });
  });

  Promise.all(itemQueries).then(itemsWithPrices => {
    db.query('INSERT INTO orders (user_id, total_amount) VALUES (?, ?)', [userId, total], (err, result) => {
      if (err) {
        return res.status(500).json({ error: err.message });
      }
      
      const orderId = result.insertId;
      const orderItems = itemsWithPrices.map(item => [orderId, item.menuItemId, item.quantity, item.price]);
      
      db.query('INSERT INTO order_items (order_id, menu_item_id, quantity, price) VALUES ?', [orderItems], (err) => {
        if (err) {
          return res.status(500).json({ error: err.message });
        }
        res.json({ message: 'Order placed successfully', orderId, total });
      });
    });
  }).catch(err => {
    res.status(500).json({ error: err.message });
  });
});

// Get all orders
app.get('/api/orders', (req, res) => {
  const query = `
    SELECT o.id, u.name as user_name, o.total_amount, o.status, o.order_date
    FROM orders o
    JOIN users u ON o.user_id = u.id
    ORDER BY o.order_date DESC
  `;
  
  db.query(query, (err, results) => {
    if (err) {
      return res.status(500).json({ error: err.message });
    }
    res.json(results);
  });
});

// 4. Update Order Status
app.put('/api/orders/:id/status', (req, res) => {
  const { status } = req.body;
  const orderId = req.params.id;
  
  db.query('UPDATE orders SET status = ? WHERE id = ?', [status, orderId], (err) => {
    if (err) {
      return res.status(500).json({ error: err.message });
    }
    res.json({ message: 'Order status updated successfully' });
  });
});

// 5. Submit Feedback
app.post('/api/feedback', (req, res) => {
  const { userId, rating, comments } = req.body;
  const query = 'INSERT INTO feedback (user_id, rating, comments) VALUES (?, ?, ?)';
  
  db.query(query, [userId, rating, comments], (err, result) => {
    if (err) {
      return res.status(500).json({ error: err.message });
    }
    res.json({ message: 'Feedback submitted successfully', feedbackId: result.insertId });
  });
});

// Get all feedback
app.get('/api/feedback', (req, res) => {
  const query = `
    SELECT f.id, u.name as user_name, f.rating, f.comments, f.created_at
    FROM feedback f
    JOIN users u ON f.user_id = u.id
    ORDER BY f.created_at DESC
  `;
  
  db.query(query, (err, results) => {
    if (err) {
      return res.status(500).json({ error: err.message });
    }
    res.json(results);
  });
});

// 6. Add Balance (Wallet Recharge)
app.post('/api/users/:id/balance', (req, res) => {
  const { amount } = req.body;
  const userId = req.params.id;
  
  db.query('UPDATE users SET balance = balance + ? WHERE id = ?', [amount, userId], (err) => {
    if (err) {
      return res.status(500).json({ error: err.message });
    }
    res.json({ message: 'Balance added successfully' });
  });
});

app.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
});